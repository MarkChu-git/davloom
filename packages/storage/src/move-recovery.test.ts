import {
  createMemoryPropertyStore,
  type PropertyStore,
  type StorageBackend,
  type StorageFailure,
} from "@davloom/core";
import { snapshot } from "@davloom/core/testing";
import { describe, expect, it } from "vitest";
import { createObjectStoreStorage } from "./object-store";
import { createMemoryDriver, type MemoryDriver } from "./testing/memory-driver";

// The synchronous limit of copies and moves, and the recovery of a move that stopped while it
// removed its source (PRD §5), on the object-store adapter.

const text = (value: string) => new Blob([value]).stream();
const failed = (failure: StorageFailure) => ({ ok: false, failure });

/** A Property Store whose calls can fail, counting every call. */
const failingProperties = () => {
  const inner = createMemoryPropertyStore();
  let rule: ((call: string) => boolean) | null = null;
  let interleaved: { when: (call: string) => boolean; run: () => Promise<unknown> } | null = null;
  const calls: string[] = [];
  const wrap =
    <A extends unknown[], R>(call: string, run: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R | { ok: false; failure: "unavailable" }> => {
      calls.push(call);
      // A competing request runs here, once, as the call starts.
      const competing = interleaved?.when(call) ? interleaved : null;
      if (competing) {
        interleaved = null;
        await competing.run();
      }
      if (rule?.(call)) return { ok: false, failure: "unavailable" };
      return await run(...args);
    };
  const store: PropertyStore = {
    get: wrap("get", (paths) => inner.get(paths)),
    patch: wrap("patch", (path, set, remove) => inner.patch(path, set, remove)),
    copyTree: wrap("copyTree", (from, to) => inner.copyTree(from, to)),
    moveTree: wrap("moveTree", (from, to) => inner.moveTree(from, to)),
    removeTree: wrap("removeTree", (path) => inner.removeTree(path)),
  };
  return {
    store,
    calls,
    failWhen: (next: ((call: string) => boolean) | null) => {
      rule = next;
    },
    /** Runs `run` once, just before the next call that `when` holds for. */
    interleave: (when: (call: string) => boolean, run: () => Promise<unknown>) => {
      interleaved = { when, run };
    },
  };
};

const make = (maxEntries?: number) => {
  const driver = createMemoryDriver();
  const properties = failingProperties();
  const storage = createObjectStoreStorage({
    driver,
    prefix: "dav/",
    properties: properties.store,
    ...(maxEntries === undefined ? {} : { maxEntries }),
  });
  return { driver, properties, storage };
};

const seedFiles = (driver: MemoryDriver, count: number) => {
  for (let i = 0; i < count; i += 1) driver.seed(`dav/src/f${String(i).padStart(4, "0")}`, `v${i}`);
};

const fileCount = (tree: Record<string, string>, root: string) =>
  Object.keys(tree).filter((key) => key.startsWith(`${root}/f`)).length;

describe("a move that stopped while removing its source", () => {
  it("resumes on a retry with Overwrite: T, and loses nothing", async () => {
    const { driver, storage } = make();
    await storage.createCollection(["src"]);
    seedFiles(driver, 1005);
    // The second batch of keys fails. The first 1,000 keys, the collection's marker and 999 files,
    // are gone from the source.
    driver.failWhen((call, key) =>
      call === "delete" && key === "dav/src/f1003" ? "unavailable" : null,
    );
    expect(await storage.move(["src"], ["dst"], { overwrite: true })).toEqual(
      failed("unavailable"),
    );
    driver.failWhen(null);
    const stopped = await snapshot(storage);
    expect(fileCount(stopped, "dst")).toBe(1005);
    expect(fileCount(stopped, "src")).toBe(6);

    expect(await storage.move(["src"], ["dst"], { overwrite: true })).toEqual({
      ok: true,
      value: { replaced: true },
    });
    const done = await snapshot(storage);
    expect(fileCount(done, "dst")).toBe(1005);
    expect(done["dst/f0000"]).toBe("v0");
    expect(done["dst/f1004"]).toBe("v1004");
    expect(Object.keys(done).some((key) => key.startsWith("src"))).toBe(false);
    expect(await storage.move(["src"], ["dst"], { overwrite: true })).toEqual(failed("not-found"));
  });

  it("copies over the destination what was added to the source since", async () => {
    const { driver, storage } = make();
    await storage.createCollection(["src"]);
    seedFiles(driver, 1002);
    driver.failWhen((call, key) =>
      call === "delete" && key === "dav/src/f1001" ? "unavailable" : null,
    );
    await storage.move(["src"], ["dst"], { overwrite: true });
    driver.failWhen(null);
    await storage.write(["src", "late"], text("late"), {});
    await storage.move(["src"], ["dst"], { overwrite: true });
    const done = await snapshot(storage);
    expect(done["dst/late"]).toBe("late");
    expect(fileCount(done, "dst")).toBe(1002);
  });

  it("replaces the destination as usual when the source records another move", async () => {
    const { driver, storage } = make();
    await storage.createCollection(["src"]);
    seedFiles(driver, 1002);
    driver.failWhen((call, key) =>
      call === "delete" && key === "dav/src/f1001" ? "unavailable" : null,
    );
    await storage.move(["src"], ["dst"], { overwrite: true });
    driver.failWhen(null);
    await storage.createCollection(["other"]);
    await storage.write(["other", "x"], text("x"), {});
    // A move to somewhere else replaces that destination; the record names dst, not other.
    await storage.move(["src"], ["other"], { overwrite: true });
    const done = await snapshot(storage);
    expect(done["other/x"]).toBeUndefined();
    // What was left of the source: the three files of the batch that failed.
    expect(fileCount(done, "other")).toBe(3);
    expect(fileCount(done, "dst")).toBe(1002);
  });

  it.each(["get", "patch", "moveTree", "removeTree"])(
    "loses nothing when the property store fails at %s, and a retry finishes",
    async (failing) => {
      const { driver, properties, storage } = make();
      await storage.createCollection(["src"]);
      seedFiles(driver, 3);
      const tag = { name: "{urn:x}tag", xml: '<x:tag xmlns:x="urn:x"/>' };
      await storage.patchProperties(["src"], [tag], []);
      await storage.patchProperties(["src", "f0001"], [tag], []);
      properties.failWhen((call) => call === failing);
      const first = await storage.move(["src"], ["dst"], { overwrite: true });
      properties.failWhen(null);
      const tree = await snapshot(storage);
      for (let i = 0; i < 3; i += 1) {
        const name = `f000${i}`;
        expect([tree[`src/${name}`], tree[`dst/${name}`]]).toContain(`v${i}`);
      }
      if (!first.ok) await storage.move(["src"], ["dst"], { overwrite: true });
      const done = await snapshot(storage);
      expect(fileCount(done, "dst")).toBe(3);
      expect(Object.keys(done).some((key) => key.startsWith("src"))).toBe(false);
      // The properties moved with their entries, whichever step failed first.
      expect(await storage.properties([["dst"], ["dst", "f0001"]])).toEqual({
        ok: true,
        value: { dst: [tag], "dst/f0001": [tag] },
      });
    },
  );
});

const stopped = async () => {
  const made = make();
  await made.storage.createCollection(["src"]);
  seedFiles(made.driver, 1002);
  await made.storage.patchProperties(
    ["src"],
    [{ name: "{urn:x}tag", xml: '<x:tag xmlns:x="urn:x"/>' }],
    [],
  );
  made.driver.failWhen((call, key) =>
    call === "delete" && key === "dav/src/f1001" ? "unavailable" : null,
  );
  await made.storage.move(["src"], ["dst"], { overwrite: true });
  made.driver.failWhen(null);
  return made;
};

describe("the record of a move", () => {
  it("is not among the properties a client reads", async () => {
    const { storage } = await stopped();
    const read = await storage.properties([["src"], ["dst"]]);
    expect(read).toEqual({
      ok: true,
      value: { src: [], dst: [{ name: "{urn:x}tag", xml: '<x:tag xmlns:x="urn:x"/>' }] },
    });
  });

  it("is out of a client's reach: a property of the same name is an ordinary one", async () => {
    const { storage } = await stopped();
    const internal = "{urn:davloom:internal}move-to";
    const planted = { name: internal, xml: '<move-to xmlns="urn:davloom:internal">dst</move-to>' };
    // Removing the name from the source does not remove the record: the retry still resumes.
    expect(await storage.patchProperties(["src"], [], [internal])).toEqual({
      ok: true,
      value: null,
    });
    // Setting it on another collection stores an ordinary property, which a client reads back.
    await storage.createCollection(["other"]);
    expect(await storage.patchProperties(["other"], [planted], [])).toEqual({
      ok: true,
      value: null,
    });
    expect(await storage.properties([["other"]])).toEqual({
      ok: true,
      value: { other: [planted] },
    });
    await storage.move(["src"], ["dst"], { overwrite: true });
    expect(fileCount(await snapshot(storage), "dst")).toBe(1002);
    // The planted property makes no resume: moving `other` over dst replaces it.
    await storage.move(["other"], ["dst"], { overwrite: true });
    expect(fileCount(await snapshot(storage), "dst")).toBe(0);
  });

  it("of a collection does not travel with a copy of an ancestor", async () => {
    const { driver, storage } = make();
    await storage.createCollection(["p"]);
    await storage.createCollection(["p", "a"]);
    for (let i = 0; i < 1002; i += 1)
      driver.seed(`dav/p/a/f${String(i).padStart(4, "0")}`, `v${i}`);
    driver.failWhen((call, key) =>
      call === "delete" && key === "dav/p/a/f1001" ? "unavailable" : null,
    );
    await storage.move(["p", "a"], ["b"], { overwrite: true });
    driver.failWhen(null);
    await storage.copy(["p"], ["q"], { overwrite: false, shallow: false });
    await storage.write(["b", "extra"], text("x"), {});
    // The copy of p/a carries no record, so moving it over b replaces b, extra included.
    await storage.move(["q", "a"], ["b"], { overwrite: true });
    const tree = await snapshot(storage);
    expect(tree["b/extra"]).toBeUndefined();
    expect(fileCount(tree, "b")).toBe(3);
  });

  it.each([
    [
      "a copy replaces the source",
      (s: StorageBackend) => s.copy(["x"], ["src"], { overwrite: true, shallow: false }),
    ],
    [
      "a move replaces the source",
      (s: StorageBackend) => s.move(["x"], ["src"], { overwrite: true }),
    ],
  ] as const)("is dropped when %s, so the new content moves as usual", async (_, replace) => {
    const { storage } = await stopped();
    await storage.createCollection(["x"]);
    await storage.write(["x", "new"], text("n"), {});
    await replace(storage);
    await storage.write(["dst", "other"], text("o"), {});
    await storage.move(["src"], ["dst"], { overwrite: true });
    const tree = await snapshot(storage);
    expect(
      Object.keys(tree)
        .filter((key) => key.startsWith("dst/"))
        .toSorted(),
    ).toEqual(["dst/", "dst/new"]);
  });

  it("of a collection inside a replaced ancestor is dropped too", async () => {
    const { driver, storage } = make();
    await storage.createCollection(["p"]);
    await storage.createCollection(["p", "a"]);
    for (let i = 0; i < 1002; i += 1)
      driver.seed(`dav/p/a/f${String(i).padStart(4, "0")}`, `v${i}`);
    driver.failWhen((call, key) =>
      call === "delete" && key === "dav/p/a/f1001" ? "unavailable" : null,
    );
    await storage.move(["p", "a"], ["b"], { overwrite: true });
    driver.failWhen(null);
    await storage.createCollection(["y"]);
    await storage.createCollection(["y", "a"]);
    await storage.write(["y", "a", "new"], text("n"), {});
    await storage.copy(["y"], ["p"], { overwrite: true, shallow: false });
    await storage.move(["p", "a"], ["b"], { overwrite: true });
    const tree = await snapshot(storage);
    expect(
      Object.keys(tree)
        .filter((key) => key.startsWith("b/"))
        .toSorted(),
    ).toEqual(["b/", "b/new"]);
  });

  it("left by a move that failed to drop it is dropped when a collection is made there", async () => {
    const { driver, properties, storage } = make();
    await storage.createCollection(["src"]);
    seedFiles(driver, 2);
    // Everything moved, but dropping the record failed: the source is gone and the record stays.
    // The move drops the destination's properties, then the records under and into it, then its own.
    let removals = 0;
    properties.failWhen((call) => call === "removeTree" && (removals += 1) === 4);
    expect(await storage.move(["src"], ["dst"], { overwrite: true })).toEqual(
      failed("unavailable"),
    );
    properties.failWhen(null);
    await storage.createCollection(["src"]);
    await storage.write(["src", "new"], text("n"), {});
    await storage.write(["dst", "other"], text("o"), {});
    await storage.move(["src"], ["dst"], { overwrite: true });
    const tree = await snapshot(storage);
    expect(
      Object.keys(tree)
        .filter((key) => key.startsWith("dst/"))
        .toSorted(),
    ).toEqual(["dst/", "dst/new"]);
  });

  it("is dropped when the source is deleted, so a new collection there moves as usual", async () => {
    const { storage } = await stopped();
    await storage.remove(["src"]);
    await storage.createCollection(["src"]);
    await storage.write(["src", "new"], text("n"), {});
    await storage.move(["src"], ["dst"], { overwrite: true });
    const tree = await snapshot(storage);
    expect(fileCount(tree, "dst")).toBe(0);
    expect(tree["dst/new"]).toBe("n");
  });

  it("does not travel with a copy of the source", async () => {
    const { storage } = await stopped();
    await storage.copy(["src"], ["copy"], { overwrite: false, shallow: false });
    // A move of the copy to dst replaces dst: the copy carries no record of the earlier move. The
    // copy holds the three files left in the source, so dst ends with three, not 1,002.
    await storage.move(["copy"], ["dst"], { overwrite: true });
    expect(fileCount(await snapshot(storage), "dst")).toBe(3);
  });
});

const readText = async (storage: StorageBackend, path: string[]) => {
  const read = await storage.read(path);
  return read.ok ? await new Response(read.value.body).text() : read.failure;
};

const retry = (storage: StorageBackend) => storage.move(["src"], ["dst"], { overwrite: true });

const stopsRemoving = (driver: MemoryDriver) => {
  driver.failWhen((call) => (call === "delete" ? "unavailable" : null));
};

// A store may give a copy another etag than its source: R2 and S3 do for a multipart upload.
const crashAfterCopy = async () => {
  const made = await stopped();
  made.driver.copiesGetNewEtag(true);
  await made.storage.write(["src", "late"], text("late"), {});
  // The resume records the copy it is about to make, copies, and stops before it records the copy.
  let patches = 0;
  made.properties.failWhen((call) => call === "patch" && (patches += 1) === 2);
  expect(await retry(made.storage)).toEqual(failed("unavailable"));
  made.properties.failWhen(null);
  expect(await readText(made.storage, ["dst", "late"])).toBe("late");
  return made;
};

describe("a resume after the destination changed", () => {
  // `stopped()` leaves dst whole (1,002 files), src with f0999, f1000 and f1001 and the move record.
  it("keeps an edit of a file the stopped move had copied", async () => {
    const { storage } = await stopped();
    await storage.write(["dst", "f0001"], text("edited"), {});
    expect(await retry(storage)).toEqual({ ok: true, value: { replaced: true } });
    expect(await readText(storage, ["dst", "f0001"])).toBe("edited");
    expect(await readText(storage, ["dst", "f1001"])).toBe("v1001");
    expect(Object.keys(await snapshot(storage)).some((key) => key.startsWith("src"))).toBe(false);
  });

  it("keeps the edit of a file the source still holds", async () => {
    const { storage } = await stopped();
    await storage.write(["dst", "f1001"], text("edited"), {});
    await retry(storage);
    expect(await readText(storage, ["dst", "f1001"])).toBe("edited");
  });

  it("does not bring back a file that was deleted from the destination", async () => {
    const { storage } = await stopped();
    await storage.remove(["dst", "f1001"]);
    await storage.remove(["dst", "f0002"]);
    expect(await retry(storage)).toEqual({ ok: true, value: { replaced: true } });
    expect(await readText(storage, ["dst", "f1001"])).toBe("not-found");
    expect(await readText(storage, ["dst", "f0002"])).toBe("not-found");
    expect(Object.keys(await snapshot(storage)).some((key) => key.startsWith("src"))).toBe(false);
  });

  it("keeps an edit made while the resume removes the source", async () => {
    const { driver, storage } = await stopped();
    let edited = false;
    // Another tool writes the destination at the step where the resume deletes the source's keys.
    driver.failWhen((call) => {
      if (call === "delete" && !edited) {
        edited = true;
        driver.seed("dav/dst/f1001", "edited");
      }
      return null;
    });
    await retry(storage);
    expect(edited).toBe(true);
    expect(await readText(storage, ["dst", "f1001"])).toBe("edited");
  });

  it("refuses, and loses nothing, when the source file changed and the destination holds it", async () => {
    const { storage } = await stopped();
    await storage.write(["src", "f1001"], text("changed in the source"), {});
    const before = await snapshot(storage);
    expect(await retry(storage)).toEqual(failed("exists"));
    expect(await snapshot(storage)).toEqual(before);
  });

  it("refuses, and loses nothing, when a file added to the source meets one at the destination", async () => {
    const { storage } = await stopped();
    await storage.write(["src", "late"], text("from the source"), {});
    await storage.write(["dst", "late"], text("from a client"), {});
    const before = await snapshot(storage);
    expect(await retry(storage)).toEqual(failed("exists"));
    expect(await snapshot(storage)).toEqual(before);
  });

  it("finishes on a retry when a resume that brought over a new file stopped while removing", async () => {
    const { driver, storage } = await stopped();
    await storage.write(["src", "late"], text("late"), {});
    stopsRemoving(driver);
    expect(await retry(storage)).toEqual(failed("unavailable"));
    driver.failWhen(null);
    expect(await retry(storage)).toEqual({ ok: true, value: { replaced: true } });
    expect(await readText(storage, ["dst", "late"])).toBe("late");
    expect(Object.keys(await snapshot(storage)).some((key) => key.startsWith("src"))).toBe(false);
  });

  it("finishes on a retry when the source file edited after the stop was brought over", async () => {
    const { driver, storage } = await stopped();
    // The client deleted its copy and edited the source's: the resume brings the edit over.
    await storage.remove(["dst", "f1001"]);
    await storage.write(["src", "f1001"], text("edited in the source"), {});
    stopsRemoving(driver);
    expect(await retry(storage)).toEqual(failed("unavailable"));
    driver.failWhen(null);
    expect(await retry(storage)).toEqual({ ok: true, value: { replaced: true } });
    expect(await readText(storage, ["dst", "f1001"])).toBe("edited in the source");
  });

  it("finishes on a retry when the stopped resume's copy has another etag than its source", async () => {
    const { storage } = await crashAfterCopy();
    expect(await retry(storage)).toEqual({ ok: true, value: { replaced: true } });
    expect(await readText(storage, ["dst", "late"])).toBe("late");
    expect(Object.keys(await snapshot(storage)).some((key) => key.startsWith("src"))).toBe(false);
  });

  it("refuses, and loses nothing, when that source file changed after the stopped resume", async () => {
    const { storage } = await crashAfterCopy();
    await storage.write(["src", "late"], text("changed"), {});
    const before = await snapshot(storage);
    expect(await retry(storage)).toEqual(failed("exists"));
    expect(await snapshot(storage)).toEqual(before);
  });

  it.each([
    ["of the same size", "lat3"],
    ["of another size", "something else"],
  ])(
    "refuses, and keeps the source file, when a client wrote a file %s where a resume stopped before copying",
    async (_, written) => {
      const { driver, storage } = await stopped();
      driver.copiesGetNewEtag(true);
      await storage.write(["src", "late"], text("late"), {});
      // The resume records that it is about to copy `late`, and stops before it does.
      driver.failWhen((call, key) =>
        call === "copy" && key === "dav/src/late" ? "unavailable" : null,
      );
      expect(await retry(storage)).toEqual(failed("unavailable"));
      driver.failWhen(null);
      await storage.write(["dst", "late"], text(written), {});
      expect(await retry(storage)).toEqual(failed("exists"));
      expect(await readText(storage, ["src", "late"])).toBe("late");
      expect(await readText(storage, ["dst", "late"])).toBe(written);
    },
  );

  it("forgets what a resume attempted when the store refuses a name and it takes its copies back", async () => {
    const { driver, properties, storage } = await stopped();
    await storage.write(["src", "late"], text("late"), {});
    driver.refuseKeys((key) => key === "dav/dst/late");
    expect(await retry(storage)).toEqual(failed("name-refused"));
    driver.refuseKeys(null);
    const recorded = await properties.store.get([["..", "davloom-moves", "src"]]);
    const xml = recorded.ok ? (recorded.value["../davloom-moves/src"]?.[0]?.xml ?? "") : "";
    expect(xml).toContain('"attempted":[]');
    // A client's file written there now is not taken for the resume's.
    driver.copiesGetNewEtag(true);
    await storage.write(["dst", "late"], text("lat3"), {});
    expect(await retry(storage)).toEqual(failed("exists"));
    expect(await readText(storage, ["src", "late"])).toBe("late");
  });

  it("refuses a file at the destination that no resume was about to copy, whatever its etag", async () => {
    const { driver, storage } = await stopped();
    driver.copiesGetNewEtag(true);
    await storage.write(["src", "late"], text("from the source"), {});
    await storage.write(["dst", "late"], text("from a client"), {});
    expect(await retry(storage)).toEqual(failed("exists"));
    expect(await readText(storage, ["dst", "late"])).toBe("from a client");
  });

  it("replaces a destination that was deleted and made again, as a move that never stopped", async () => {
    const { storage } = await stopped();
    await storage.remove(["dst"]);
    await storage.createCollection(["dst"]);
    await storage.write(["dst", "foreign"], text("foreign"), {});
    expect(await retry(storage)).toEqual({ ok: true, value: { replaced: true } });
    const tree = await snapshot(storage);
    expect(tree["dst/foreign"]).toBeUndefined();
    expect(Object.keys(tree).filter((key) => key.startsWith("dst/f"))).toEqual([
      "dst/f0999",
      "dst/f1000",
      "dst/f1001",
    ]);
    expect(Object.keys(tree).some((key) => key.startsWith("src"))).toBe(false);
  });

  it("replaces a destination that a copy made again", async () => {
    const { storage } = await stopped();
    await storage.createCollection(["keep"]);
    await storage.write(["keep", "foreign"], text("foreign"), {});
    await storage.remove(["dst"]);
    await storage.copy(["keep"], ["dst"], { overwrite: false, shallow: false });
    await retry(storage);
    const tree = await snapshot(storage);
    expect(tree["dst/foreign"]).toBeUndefined();
    expect(tree["dst/f1001"]).toBe("v1001");
  });

  it("does not resume into a destination recreated between the move's first look and its record", async () => {
    const { properties, storage } = await stopped();
    // The competing requests run as the retry reads its record, after it saw the old destination.
    properties.interleave(
      (call) => call === "get",
      async () => {
        await storage.remove(["dst"]);
        await storage.createCollection(["dst"]);
        await storage.write(["dst", "foreign"], text("foreign"), {});
      },
    );
    await retry(storage);
    const tree = await snapshot(storage);
    expect(tree["dst/foreign"]).toBeUndefined();
    expect(tree["dst/f1001"]).toBe("v1001");
    expect(Object.keys(tree).some((key) => key.startsWith("src"))).toBe(false);
  });

  it("does not resume when the source was removed and made again before the retry", async () => {
    const { storage } = await stopped();
    await storage.remove(["src"]);
    await storage.createCollection(["src"]);
    await storage.write(["src", "new"], text("n"), {});
    await retry(storage);
    const tree = await snapshot(storage);
    expect(Object.keys(tree).filter((key) => key.startsWith("dst/"))).toEqual(["dst/", "dst/new"]);
  });
});

const limitTree = async (storage: StorageBackend, files: number) => {
  await storage.createCollection(["src"]);
  for (let i = 0; i < files; i += 1) await storage.write(["src", `f000${i}`], text(`v${i}`), {});
};

describe("the synchronous limit", () => {
  it.each([
    ["copy", (s: StorageBackend) => s.copy(["src"], ["dst"], { overwrite: false, shallow: false })],
    ["move", (s: StorageBackend) => s.move(["src"], ["dst"], { overwrite: false })],
  ] as const)("refuses a %s over the limit and changes nothing", async (_, run) => {
    // The collection's marker and four files: five objects, over a limit of four.
    const { storage } = make(4);
    await limitTree(storage, 4);
    const before = await snapshot(storage);
    expect(await run(storage)).toEqual(failed("too-many"));
    expect(await snapshot(storage)).toEqual(before);
  });

  it.each([
    ["copy", (s: StorageBackend) => s.copy(["src"], ["dst"], { overwrite: false, shallow: false })],
    ["move", (s: StorageBackend) => s.move(["src"], ["dst"], { overwrite: false })],
    [
      "shallow copy",
      (s: StorageBackend) => s.copy(["src"], ["dst"], { overwrite: false, shallow: true }),
    ],
  ] as const)("allows a %s at the limit", async (_, run) => {
    const { storage } = make(5);
    await limitTree(storage, 4);
    expect((await run(storage)).ok).toBe(true);
  });

  it("counts a destination that the move replaces", async () => {
    const { storage } = make(8);
    await limitTree(storage, 3);
    await storage.createCollection(["dst"]);
    for (let i = 0; i < 4; i += 1) await storage.write(["dst", `old${i}`], text("o"), {});
    const before = await snapshot(storage);
    // Four source objects and five destination objects: nine, over eight.
    expect(await storage.move(["src"], ["dst"], { overwrite: true })).toEqual(failed("too-many"));
    expect(await snapshot(storage)).toEqual(before);
  });

  it("allows a shallow copy of any collection, and any single file", async () => {
    const { storage } = make(1);
    await limitTree(storage, 4);
    expect((await storage.copy(["src"], ["dst"], { overwrite: false, shallow: true })).ok).toBe(
      true,
    );
    expect((await storage.move(["src", "f0000"], ["one"], { overwrite: false })).ok).toBe(true);
  });
});
