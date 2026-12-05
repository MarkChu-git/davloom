import { storageContract } from "@davloom/core/testing";
import { describe, expect, it } from "vitest";
import { CHUNK_BYTES, durableObjectStorage, type StorageObject } from "../src/durable-object";
import type { FullStorageObject } from "./worker";

// The cases of the Durable Objects adapter, run in workerd (durable-object.test.ts, test:storage)
// and on Bun with bun:sqlite (src/durable-object.test.ts, with the unit tests' coverage).

export interface DurableObjectSuiteOptions {
  readonly storage: DurableObjectNamespace<StorageObject>;
  /** Objects of the subclass whose inserts and updates fail once `setFull(true)` is called. */
  readonly full: DurableObjectNamespace<FullStorageObject>;
  /** Model-based sequences of the storage contract. */
  readonly runs: number;
}

const bytes = (length: number, seed = 1) =>
  Uint8Array.from({ length }, (_, i) => (i * 31 + seed) % 251);
const streamOf = (data: Uint8Array<ArrayBuffer>) => new Blob([data]).stream();
const read = async (stream: ReadableStream<Uint8Array>) =>
  new Uint8Array(await new Response(stream).arrayBuffer());

export const durableObjectSuite = (
  runtime: string,
  { storage: namespace, full: fullNamespace, runs }: DurableObjectSuiteOptions,
) => {
  const fresh = () => durableObjectStorage(namespace, crypto.randomUUID());

  /** A backend whose storage was released, as removing the backend does. */
  const removed = async () => {
    const name = crypto.randomUUID();
    const storage = durableObjectStorage(namespace, name);
    await storage.createCollection(["d"]);
    await storage.remove(["d"]);
    expect(await storage.release?.()).toEqual({ ok: true, value: null });
    return { storage, stub: namespace.get(namespace.idFromName(name)) };
  };

  storageContract(`Durable Objects, ${runtime}`, { make: fresh, runs });

  describe(`Durable Objects adapter, ${runtime}`, () => {
    it.each([0, 1, CHUNK_BYTES - 1, CHUNK_BYTES, CHUNK_BYTES + 1, 3 * CHUNK_BYTES + 17])(
      "stores %i bytes in chunks and reads them back",
      { timeout: 60_000 },
      async (length) => {
        const storage = fresh();
        const data = bytes(length);
        const written = await storage.write(["f"], streamOf(data), { size: length });
        expect(written.ok).toBe(true);
        const result = await storage.read(["f"]);
        expect(result.ok && (await read(result.value.body))).toEqual(data);
      },
    );

    it.each([
      [0, 10],
      [CHUNK_BYTES - 5, CHUNK_BYTES + 5],
      [CHUNK_BYTES, 2 * CHUNK_BYTES],
      [2 * CHUNK_BYTES + 3, 2 * CHUNK_BYTES + 4],
    ])("reads the range %i to %i across chunks", { timeout: 60_000 }, async (start, stop) => {
      const storage = fresh();
      const data = bytes(3 * CHUNK_BYTES);
      await storage.write(["f"], streamOf(data), {});
      const result = await storage.read(["f"], { start, stop });
      expect(result.ok && (await read(result.value.body))).toEqual(data.slice(start, stop));
    });

    // The pull loop of `read` against every pair of points where a chunk begins or ends, for files
    // that end inside a chunk, at its end and just after it (formal/fstar/storage/Chunks.fst).
    it.each([CHUNK_BYTES - 1, CHUNK_BYTES, CHUNK_BYTES + 1, 2 * CHUNK_BYTES])(
      "reads every range between the chunk boundaries of a file of %i bytes",
      { timeout: 60_000 },
      async (length) => {
        const storage = fresh();
        const data = bytes(length);
        await storage.write(["f"], streamOf(data), { size: length });
        const points = [
          ...new Set(
            [
              0,
              1,
              CHUNK_BYTES - 1,
              CHUNK_BYTES,
              CHUNK_BYTES + 1,
              2 * CHUNK_BYTES - 1,
              length - 1,
              length,
            ].filter((point) => point >= 0 && point <= length),
          ),
        ];
        for (const start of points) {
          for (const stop of points) {
            if (stop <= start) continue;
            const result = await storage.read(["f"], { start, stop });
            const got = result.ok ? await read(result.value.body) : new Uint8Array();
            // A loop, since toEqual on a megabyte is slow.
            let differs = got.length !== stop - start;
            for (let index = 0; !differs && index < got.length; index += 1) {
              differs = got[index] !== data[start + index];
            }
            expect(differs, `${start}-${stop}`).toBe(false);
          }
        }
      },
    );

    it("moving a collection keeps the content of everything under it", async () => {
      const storage = fresh();
      await storage.createCollection(["d"]);
      await storage.createCollection(["d", "e"]);
      await storage.write(["d", "e", "f"], streamOf(bytes(CHUNK_BYTES + 3)), {});
      expect((await storage.move(["d"], ["m"], { overwrite: false })).ok).toBe(true);
      const result = await storage.read(["m", "e", "f"]);
      expect(result.ok && (await read(result.value.body)).length).toBe(CHUNK_BYTES + 3);
    });

    it("a full object refuses writes and still reads, lists and removes", async () => {
      const id = fullNamespace.idFromName(crypto.randomUUID());
      const full = durableObjectStorage(
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a namespace that always reaches one object
        {
          get: () => fullNamespace.get(id),
          idFromName: () => id,
        } as unknown as DurableObjectNamespace<StorageObject>,
        "full",
      );
      expect((await full.write(["f"], streamOf(bytes(10)), {})).ok).toBe(true);
      await fullNamespace.get(id).setFull(true);
      expect(await full.write(["g"], streamOf(bytes(10)), {})).toEqual({
        ok: false,
        failure: "insufficient-storage",
      });
      expect(await full.createCollection(["d"])).toEqual({
        ok: false,
        failure: "insufficient-storage",
      });
      expect(await full.copy(["f"], ["h"], { overwrite: false, shallow: false })).toEqual({
        ok: false,
        failure: "insufficient-storage",
      });
      expect((await full.list([])).ok).toBe(true);
      expect((await full.read(["f"])).ok).toBe(true);
      expect((await full.remove(["f"])).ok).toBe(true);
    });

    it("reports its quota against the 1 GB object limit", async () => {
      const storage = fresh();
      await storage.write(["f"], streamOf(bytes(1000)), {});
      const quota = await storage.quota?.([]);
      expect(quota?.ok && quota.value.used).toBe(1000);
      expect(quota?.ok && quota.value.available).toBeGreaterThan(900_000_000);
      expect(quota?.ok && quota.value.available).toBeLessThan(1_000_000_000);
    });

    it("destroys only an empty object", async () => {
      const name = crypto.randomUUID();
      const stub = namespace.get(namespace.idFromName(name));
      const storage = durableObjectStorage(namespace, name);
      await storage.write(["f"], null, {});
      expect(await stub.destroyIfEmpty()).toEqual({ ok: false, failure: "exists" });
      await storage.remove(["f"]);
      expect(await stub.destroyIfEmpty()).toEqual({ ok: true, value: null });
    });

    describe("after its backend was removed", () => {
      const gone = { ok: false, failure: "unavailable" };

      it("fails every call closed, also through a stub that was made before", async () => {
        const { storage, stub } = await removed();
        const calls = [
          storage.stat([]),
          storage.list([]),
          storage.read(["f"]),
          storage.write(["f"], streamOf(bytes(3)), {}),
          storage.createCollection(["d"]),
          storage.remove(["f"]),
          storage.copy(["a"], ["b"], { overwrite: false, shallow: false }),
          storage.move(["a"], ["b"], { overwrite: false }),
          storage.properties([[]]),
          storage.patchProperties([], [], []),
          storage.usage(),
          storage.quota?.([]),
          stub.stat(["f"]),
        ];
        for (const call of calls) expect(await call).toEqual(gone);
        expect(await storage.release?.()).toEqual({ ok: true, value: null });
      });

      it("refuses a write that was streaming when it was removed, and keeps nothing of it", async () => {
        const name = crypto.randomUUID();
        const storage = durableObjectStorage(namespace, name);
        const stream = new TransformStream<Uint8Array, Uint8Array>();
        const sender = stream.writable.getWriter();
        const first = sender.write(bytes(10));
        const body = stream.readable;
        const writing = storage.write(["f"], body, {});
        // Let the write take its first bytes, then remove the backend while it waits for the rest.
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(await storage.release?.()).toEqual({ ok: true, value: null });
        await first;
        await sender.close();
        expect(await writing).toEqual(gone);
        expect(await storage.adopt?.()).toEqual({ ok: true, value: null });
        expect(await storage.list([])).toEqual({ ok: true, value: [] });
        expect(await storage.usage()).toEqual({
          ok: true,
          value: { files: 0, collections: 0, bytes: 0 },
        });
      });

      it("starts clean when the same id is adopted again", async () => {
        const { storage } = await removed();
        expect(await storage.adopt?.()).toEqual({ ok: true, value: null });
        expect(await storage.list([])).toEqual({ ok: true, value: [] });
        expect((await storage.write(["f"], streamOf(bytes(5)), {})).ok).toBe(true);
        // Adopting an object that is in use changes nothing.
        expect(await storage.adopt?.()).toEqual({ ok: true, value: null });
        expect((await storage.stat(["f"])).ok).toBe(true);
      });
    });

    it("answers unavailable when the object cannot be reached", async () => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a namespace whose stubs cannot be made
      const broken = {
        get: () => {
          throw new Error("down");
        },
        idFromName: () => ({}),
      } as unknown as DurableObjectNamespace<StorageObject>;
      expect(await durableObjectStorage(broken, "x").stat([])).toEqual({
        ok: false,
        failure: "unavailable",
      });
    });
  });

  /** A collection `src` holding `files` empty files, so a copy writes files + 1 entries. */
  const tree = async (files: number) => {
    const storage = fresh();
    await storage.createCollection(["src"]);
    await Promise.all(
      Array.from({ length: files }, (_, i) =>
        storage.write(["src", `f${i}`], new Blob([]).stream(), { size: 0 }),
      ),
    );
    return storage;
  };

  describe(`the synchronous limit of the Durable Objects adapter, ${runtime}`, () => {
    it("copies a tree of exactly 1,000 entries", { timeout: 60_000 }, async () => {
      const storage = await tree(999);
      expect((await storage.copy(["src"], ["dst"], { overwrite: false, shallow: false })).ok).toBe(
        true,
      );
    });

    it(
      "refuses to copy a tree of 1,001 entries, and changes nothing",
      { timeout: 60_000 },
      async () => {
        const storage = await tree(1000);
        expect(await storage.copy(["src"], ["dst"], { overwrite: false, shallow: false })).toEqual({
          ok: false,
          failure: "too-many",
        });
        expect(await storage.stat(["dst"])).toEqual({ ok: false, failure: "not-found" });
        // A move only renames, so it has no limit; a shallow copy writes one entry.
        expect((await storage.copy(["src"], ["one"], { overwrite: false, shallow: true })).ok).toBe(
          true,
        );
        expect((await storage.move(["src"], ["moved"], { overwrite: false })).ok).toBe(true);
      },
    );
  });
};
