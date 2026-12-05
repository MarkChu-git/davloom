import { createMemoryStorage, type StorageBackend } from "@davloom/core";
import { describe, expect, it } from "vitest";
import { createMemoryLockStore, type Lock, type LockStore } from "./locks";
import { BASE, ORIGIN, setup } from "./test/harness";

// The windows between a request's check of the locks and its write (formal/webdav F1, F3, F4),
// closed with interleavings played step by step: a hook in the storage backend runs the rival
// request at the point where the real race would let it in.

const NOW = Date.UTC(2026, 10, 24, 12, 0, 0);

const lockinfo = (scope = "exclusive") =>
  `<?xml version="1.0" encoding="utf-8"?><D:lockinfo xmlns:D="DAV:"><D:lockscope><D:${scope}/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>`;

const proppatch =
  '<?xml version="1.0" encoding="utf-8"?><D:propertyupdate xmlns:D="DAV:"><D:set><D:prop><x:a xmlns:x="urn:x">1</x:a></D:prop></D:set></D:propertyupdate>';

type Op = "write" | "createCollection" | "remove" | "move" | "copy" | "patchProperties";

/** A backend that runs `hook` once, just before (or after) the first call of `op` reaches the real one. */
const hooked = (
  inner: StorageBackend,
  op: Op,
  hook: () => Promise<unknown>,
  when: "before" | "after" = "before",
): StorageBackend => {
  let fired = false;
  // oxlint-disable-next-line typescript/no-explicit-any -- one wrapper for every operation signature
  const wrapped = (...args: any[]) => {
    // oxlint-disable-next-line typescript/no-explicit-any -- as above
    const call = (): Promise<unknown> => Reflect.apply(inner[op], inner, args);
    if (fired) return call();
    fired = true;
    return when === "before"
      ? hook().then(call)
      : call().then(async (result) => {
          await hook();
          return result;
        });
  };
  return { ...inner, [op]: wrapped };
};

const probe: Lock = {
  token: "urn:uuid:probe",
  root: [],
  depth: "infinity",
  scope: "shared",
  owner: "",
  timeout: 60,
  expires: NOW + 60_000,
};

/** A lock store that guards nothing: what the handler would face without the write guard. */
const unguarded = (inner: LockStore): LockStore => ({
  ...inner,
  guard: () => Promise.resolve({ release: () => Promise.resolve() }),
});

const world = async (make: (inner: StorageBackend) => StorageBackend = (inner) => inner) => {
  const inner = createMemoryStorage({ now: () => NOW });
  const store = createMemoryLockStore();
  const w = setup({ storage: make(inner), locks: store });
  const seed = setup({ storage: inner, locks: store });
  await seed.mkcol("/c");
  await seed.put("/c/f.txt", "f");
  await seed.mkcol("/c/d");
  await seed.put("/c/d/g.txt", "g");
  await seed.mkcol("/out");
  await seed.put("/out/h.txt", "h");
  return { ...w, inner, store, seed };
};

const lockOf = async (
  w: Awaited<ReturnType<typeof world>>,
  path: string,
  depth: "0" | "infinity",
  scope = "exclusive",
) => {
  const response = await w.seed.dav("LOCK", path, { headers: { depth }, body: lockinfo(scope) });
  expect(response.status).toBe(200);
  return (response.headers.get("lock-token") ?? "").slice(1, -1);
};

const tokensAt = async (store: LockStore, path: string[], descendants = false) =>
  (await store.covering(path, { descendants, now: NOW })).map((held) => held.token).toSorted();

/** A lock store that counts what writes to it. */
const counted = (inner: LockStore) => {
  const calls: string[] = [];
  const store: LockStore = {
    ...inner,
    create: (lock, now) => (calls.push("create"), inner.create(lock, now)),
    removeMany: (tokens) => (calls.push("removeMany"), inner.removeMany(tokens)),
    guard: (checks, submitted, now) => (calls.push("guard"), inner.guard(checks, submitted, now)),
  };
  return { store, calls };
};

describe("F1: no lock is granted beside a lock the request saw, between its check and its write", () => {
  const DEST = { destination: `${ORIGIN}${BASE}/out/moved` };

  // A request that is covered by a lock it submits holds a guard until it ends. The lock is shared,
  // so that a second shared lock does not conflict with it: only the guard can refuse the rival.
  it.each<
    [
      string,
      Op,
      [string, string, Record<string, string>, string?],
      [string, "0" | "infinity"],
      [string, "0" | "infinity"],
      number,
    ]
  >([
    // [what, the operation the rival gets in before, the request, the lock it submits, the rival's lock, the answer]
    [
      "PUT over a file",
      "write",
      ["PUT", "/c/f.txt", {}, "y"],
      ["/c/f.txt", "0"],
      ["/c/f.txt", "0"],
      204,
    ],
    [
      "PUT over a file under a deep lock",
      "write",
      ["PUT", "/c/f.txt", {}, "y"],
      ["/c", "infinity"],
      ["/c/f.txt", "0"],
      204,
    ],
    ["PUT of a new file", "write", ["PUT", "/c/new.txt", {}, "y"], ["/c", "0"], ["/c", "0"], 201],
    ["MKCOL", "createCollection", ["MKCOL", "/c/n", {}], ["/c", "0"], ["/c", "0"], 201],
    [
      "PROPPATCH",
      "patchProperties",
      ["PROPPATCH", "/c/f.txt", {}, proppatch],
      ["/c/f.txt", "0"],
      ["/c/f.txt", "0"],
      207,
    ],
    [
      "DELETE of a file",
      "remove",
      ["DELETE", "/c/f.txt", {}],
      ["/c/f.txt", "0"],
      ["/c/f.txt", "0"],
      204,
    ],
    [
      "DELETE of a collection, a lock on a member",
      "remove",
      ["DELETE", "/c", {}],
      ["/c/d/g.txt", "0"],
      ["/c/d/g.txt", "0"],
      204,
    ],
    [
      "MOVE, a lock on the destination's parent",
      "move",
      ["MOVE", "/c/f.txt", DEST],
      ["/c/f.txt", "0"],
      ["/out", "0"],
      201,
    ],
    [
      "MOVE of a collection, a lock on a member",
      "move",
      ["MOVE", "/c", DEST],
      ["/c/d/g.txt", "0"],
      ["/c/d/g.txt", "0"],
      201,
    ],
    [
      "COPY, a lock on the destination's parent",
      "copy",
      ["COPY", "/c/f.txt", DEST],
      ["/out", "0"],
      ["/out", "0"],
      201,
    ],
    [
      "COPY over a file",
      "copy",
      ["COPY", "/c/f.txt", { destination: `${ORIGIN}${BASE}/out/h.txt` }],
      ["/out/h.txt", "0"],
      ["/out/h.txt", "0"],
      204,
    ],
  ])("%s", async (_, op, [method, path, headers, body], [heldPath, heldDepth], rival, answer) => {
    let rivalStatus = 0;
    const w = await world((inner) =>
      hooked(inner, op, async () => {
        rivalStatus = (
          await w.seed.dav("LOCK", rival[0], {
            headers: { depth: rival[1] },
            body: lockinfo("shared"),
          })
        ).status;
      }),
    );
    const held = await lockOf(w, heldPath, heldDepth, "shared");
    const response = await w.dav(method, path, {
      headers: { ...headers, if: `<${BASE}${heldPath}> (<${held}>)` },
      ...(body === undefined ? {} : { body }),
    });
    expect(response.status).toBe(answer);
    // The rival was told no, and holds nothing.
    expect(rivalStatus).toBe(423);
    expect((await tokensAt(w.store, [], true)).filter((token) => token !== held)).toEqual([]);
    // The guard went with the request: a lock on the whole tree is granted again.
    expect(await w.store.create(probe, NOW)).toBe(true);
  });

  it("releases the guard after a write the backend refuses", async () => {
    const w = await world();
    const held = await lockOf(w, "/c", "infinity", "shared");
    const refused = await w.put("/c/missing/x.txt", "y", { if: `<${BASE}/c> (<${held}>)` });
    expect(refused.status).toBe(409);
    expect(await w.store.create(probe, NOW)).toBe(true);
  });

  it("releases the guard after a backend that throws", async () => {
    const w = await world((inner) => ({
      ...inner,
      write: () => Promise.reject(new Error("boom")),
    }));
    const held = await lockOf(w, "/c/f.txt", "0", "shared");
    await expect(w.put("/c/f.txt", "y", { if: `(<${held}>)` })).rejects.toThrow("boom");
    expect(await w.store.create(probe, NOW)).toBe(true);
  });

  it("answers 423 for a lock that is there, and guards nothing for a request that is refused", async () => {
    const w = await world();
    const token = await lockOf(w, "/c/f.txt", "0");
    expect((await w.put("/c/f.txt", "y")).status).toBe(423);
    expect((await w.put("/c/f.txt", "y", { if: `(<${token}>)` })).status).toBe(204);
    expect(await w.store.create({ ...probe, root: ["x"] }, NOW)).toBe(true);
  });

  it("names the lock that appeared between the check and the guard", async () => {
    // A store whose first guard finds a shared lock granted since the check.
    const w = await world();
    const held = await lockOf(w, "/c/f.txt", "0", "shared");
    let refusals = 1;
    const store: LockStore = {
      ...w.store,
      guard: async (checks, submitted, now) => {
        if (refusals > 0) {
          refusals -= 1;
          await w.store.create(
            { ...probe, token: "urn:uuid:late", root: ["c", "f.txt"], depth: "0" },
            NOW,
          );
          return null;
        }
        return await w.store.guard(checks, submitted, now);
      },
    };
    const racing = setup({ storage: w.storage, locks: store });
    const response = await racing.put("/c/f.txt", "y", { if: `(<${held}>)` });
    // The second look found the lock, and the request, which did not submit it, is refused.
    expect(response.status).toBe(423);
    expect(await response.text()).toContain(`${BASE}/c/f.txt`);
  });
});

// The price of keeping D1 rows written at zero for a request that no lock touches: nothing is
// guarded, so a first lock granted between the read of the locks and the write is not stopped.
describe("a request that no lock covers writes no lock rows", () => {
  it.each([
    ["PUT over a file", "PUT", "/c/f.txt", {}],
    ["PUT of a new file", "PUT", "/c/new.txt", {}],
    ["MKCOL", "MKCOL", "/c/n", {}],
    ["DELETE of a collection", "DELETE", "/c", {}],
    ["MOVE", "MOVE", "/c/f.txt", { destination: `${ORIGIN}${BASE}/out/moved` }],
    ["COPY over a file", "COPY", "/c/f.txt", { destination: `${ORIGIN}${BASE}/out/h.txt` }],
  ])("%s", async (_, method, path, headers) => {
    const w = await world();
    const { store, calls } = counted(w.store);
    const racing = setup({ storage: w.storage, locks: store });
    const response = await racing.dav(method, path, { headers, body: method === "PUT" ? "y" : "" });
    expect(response.status).toBeLessThan(300);
    expect(calls).toEqual([]);
  });

  it("does not stop a first lock granted between the read of the locks and the write", async () => {
    let rival = 0;
    const w = await world((inner) =>
      hooked(inner, "write", async () => {
        rival = (
          await w.seed.dav("LOCK", "/c/f.txt", { headers: { depth: "0" }, body: lockinfo() })
        ).status;
      }),
    );
    expect((await w.put("/c/f.txt", "y")).status).toBe(204);
    expect(rival).toBe(200);
    expect(await tokensAt(w.store, ["c", "f.txt"])).toHaveLength(1);
  });

  it("guards once a lock covers the paths", async () => {
    const w = await world();
    const held = await lockOf(w, "/c/f.txt", "0");
    const { store, calls } = counted(w.store);
    const racing = setup({ storage: w.storage, locks: store });
    expect((await racing.put("/c/f.txt", "y", { if: `(<${held}>)` })).status).toBe(204);
    expect(calls).toEqual(["guard"]);
  });
});

describe("F3: a request removes only the locks it saw", () => {
  it.each([
    ["DELETE", "DELETE", {}, "/c"],
    ["MOVE", "MOVE", { destination: `${ORIGIN}${BASE}/moved` }, "/c"],
  ])(
    "%s keeps a lock granted after its check, and drops the one it saw",
    async (_, method, headers, path) => {
      const w = await world();
      const seen = await lockOf(w, "/c/d/g.txt", "0");
      const racing = setup({
        storage: hooked(
          w.inner,
          method === "DELETE" ? "remove" : "move",
          () =>
            w.store.create(
              { ...probe, token: "urn:uuid:late", root: ["c", "late"], depth: "0" },
              NOW,
            ),
          "after",
        ),
        locks: unguarded(w.store),
      });
      const response = await racing.dav(method, path, {
        headers: { ...headers, if: `<${BASE}/c/d/g.txt> (<${seen}>)` },
      });
      expect(response.status).toBeLessThan(300);
      expect(await tokensAt(w.store, [], true)).toEqual(["urn:uuid:late"]);
    },
  );

  it("keeps the lock of an ancestor that the request submitted", async () => {
    const w = await world();
    const above = await lockOf(w, "/c", "infinity");
    const response = await w.dav("DELETE", "/c/d", { headers: { if: `(<${above}>)` } });
    expect(response.status).toBe(204);
    expect(await tokensAt(w.store, ["c"])).toEqual([above]);
  });
});

describe("F4: the locks under a replaced destination go with it", () => {
  const to = `${ORIGIN}${BASE}/out/h.txt`;

  it.each<[string, string, string]>([
    ["MOVE", "/c/f.txt", "/out/h.txt"],
    ["COPY", "/c/f.txt", "/out/h.txt"],
    ["MOVE", "/c/d", "/out/h.txt"],
    ["COPY", "/c/d", "/out/h.txt"],
  ])("%s %s over %s drops a lock on the destination", async (method, from, target) => {
    const w = await world();
    const held = await lockOf(w, target, "0");
    const response = await w.dav(method, from, {
      headers: { destination: to, overwrite: "T", if: `<${BASE}${target}> (<${held}>)` },
    });
    expect(response.status).toBe(204);
    expect(await tokensAt(w.store, ["out", "h.txt"])).toEqual([]);
    // Nothing is left to lock the destination out.
    expect(
      (await w.seed.dav("LOCK", target, { headers: { depth: "0" }, body: lockinfo() })).status,
    ).toBe(200);
  });

  it.each(["MOVE", "COPY"])(
    "%s over a collection drops the locks on its members",
    async (method) => {
      const w = await world();
      await w.seed.mkcol("/out/dir");
      await w.seed.put("/out/dir/x.txt", "x");
      const member = await lockOf(w, "/out/dir/x.txt", "0");
      const response = await w.dav(method, "/c/d", {
        headers: {
          destination: `${ORIGIN}${BASE}/out/dir`,
          overwrite: "T",
          if: `<${BASE}/out/dir/x.txt> (<${member}>)`,
        },
      });
      expect(response.status).toBe(204);
      expect(await tokensAt(w.store, ["out", "dir"], true)).toEqual([]);
    },
  );

  it("keeps the lock of an ancestor of the destination, and the locks of a refused request", async () => {
    const w = await world();
    const above = await lockOf(w, "/out", "infinity");
    const response = await w.dav("COPY", "/c/f.txt", {
      headers: { destination: to, overwrite: "T", if: `<${BASE}/out/h.txt> (<${above}>)` },
    });
    expect(response.status).toBe(204);
    expect(await tokensAt(w.store, ["out"])).toEqual([above]);

    const refused = await w.dav("COPY", "/c/f.txt", {
      headers: { destination: to, overwrite: "F", if: `<${BASE}/out/h.txt> (<${above}>)` },
    });
    expect(refused.status).toBe(412);
    expect(await tokensAt(w.store, ["out"])).toEqual([above]);
  });

  it("keeps a lock on a destination that nothing replaced", async () => {
    const w = await world();
    const held = await lockOf(w, "/out", "0");
    const response = await w.dav("COPY", "/c/f.txt", {
      headers: { destination: `${ORIGIN}${BASE}/out/new.txt`, if: `<${BASE}/out> (<${held}>)` },
    });
    expect(response.status).toBe(201);
    expect(await tokensAt(w.store, ["out"])).toEqual([held]);
  });
});
