import { createMemoryPropertyStore } from "@davloom/core";
import { storageContract } from "@davloom/core/testing";
import { describe, expect, it } from "vitest";
import { createObjectStoreStorage } from "../src/object-store";
import { CREATED_METADATA } from "../src/object-store";
import { createR2Driver } from "../src/r2";

// The cases of the R2 driver, run against Miniflare's R2 in workerd (r2.test.ts, test:storage) and
// against a bucket in memory on Bun (src/r2.test.ts, with the unit tests' coverage). Each backend
// takes a prefix of its own in the one bucket, as backends sharing a bucket do.
const bytes = (length: number) => Uint8Array.from({ length }, (_, i) => (i * 7) % 256);
const streamOf = (data: Uint8Array<ArrayBuffer>) => new Blob([data]).stream();

export const r2Suite = (runtime: string, bucket: R2Bucket, runs: number) => {
  const fresh = () =>
    createObjectStoreStorage({
      driver: createR2Driver({ bucket, partSize: 5 * 1024 * 1024 }),
      prefix: `${crypto.randomUUID()}/`,
      properties: createMemoryPropertyStore(),
    });

  storageContract(`R2, ${runtime}`, { make: fresh, runs });

  describe(`R2 driver, ${runtime}`, () => {
    it("keeps the creation time under the name the buckets already hold", () => {
      expect(CREATED_METADATA).toBe("davloom-created");
    });

    it.each([0, 1, 5 * 1024 * 1024 + 3, 11 * 1024 * 1024])(
      "uploads %i bytes of unknown length in parts and reads them back",
      { timeout: 60_000 },
      async (length) => {
        const storage = fresh();
        const data = bytes(length);
        expect((await storage.write(["f"], streamOf(data), {})).ok).toBe(true);
        const read = await storage.read(["f"]);
        expect(
          read.ok && new Uint8Array(await new Response(read.value.body).arrayBuffer()),
        ).toEqual(data);
      },
    );

    it("reads a range", async () => {
      const storage = fresh();
      await storage.write(["f"], streamOf(bytes(100)), { size: 100 });
      const read = await storage.read(["f"], { start: 10, stop: 20 });
      expect(read.ok && new Uint8Array(await new Response(read.value.body).arrayBuffer())).toEqual(
        bytes(100).slice(10, 20),
      );
    });

    it("refuses a create-only write over an object, with a known and an unknown length", async () => {
      const driver = createR2Driver({ bucket: bucket });
      const key = `${crypto.randomUUID()}/f`;
      expect((await driver.put(key, null, { created: 1, ifNoneMatch: true })).ok).toBe(true);
      expect(await driver.put(key, null, { created: 1, ifNoneMatch: true })).toEqual({
        ok: false,
        failure: "exists",
      });
      expect(await driver.put(key, streamOf(bytes(3)), { created: 1, ifNoneMatch: true })).toEqual({
        ok: false,
        failure: "exists",
      });
    });

    it("refuses a put that expects another ETag, with a known and an unknown length", async () => {
      const driver = createR2Driver({ bucket: bucket });
      const key = `${crypto.randomUUID()}/f`;
      const first = await driver.put(key, streamOf(bytes(2)), { length: 2, created: 1 });
      if (!first.ok) throw new Error("the first put failed");
      const stale = { created: 1, ifMatch: "not-the-etag" };
      const refused = { ok: false, failure: "precondition-failed" };
      expect(await driver.put(key, streamOf(bytes(3)), { ...stale, length: 3 })).toEqual(refused);
      expect(await driver.put(key, streamOf(bytes(3)), stale)).toEqual(refused);
      expect(await driver.put(`${key}-missing`, null, stale)).toEqual(refused);
      const head = await driver.head(key);
      expect(head.ok && head.value?.etag).toBe(first.value.etag);
      const replaced = await driver.put(key, streamOf(bytes(4)), {
        created: 1,
        ifMatch: first.value.etag,
      });
      expect(replaced.ok && replaced.value.etag).not.toBe(first.value.etag);
    });

    it("of writes that expect one ETag, with an unknown length, exactly one wins", async () => {
      const storage = fresh();
      const first = await storage.write(["f"], streamOf(bytes(1)), {});
      if (!first.ok) throw new Error("the first write failed");
      const results = await Promise.all(
        [2, 3, 4, 5].map((length) =>
          storage.write(["f"], streamOf(bytes(length)), { ifMatch: first.value.entry.etag }),
        ),
      );
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.every((result) => result.ok || result.failure === "precondition-failed")).toBe(
        true,
      );
    });

    it("of create-only writes of one key, with an unknown length, exactly one wins", async () => {
      const storage = fresh();
      const results = await Promise.all(
        [2, 3, 4, 5].map((length) =>
          storage.write(["f"], streamOf(bytes(length)), { ifAbsent: true }),
        ),
      );
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.every((result) => result.ok || result.failure === "exists")).toBe(true);
    });

    it("copies an object with its metadata, and reports a missing source", async () => {
      const driver = createR2Driver({ bucket: bucket });
      const prefix = `${crypto.randomUUID()}/`;
      await driver.put(`${prefix}a`, streamOf(bytes(5)), {
        length: 5,
        created: 42,
        contentType: "text/plain",
      });
      expect(await driver.copy(`${prefix}a`, `${prefix}b`)).toEqual({ ok: true, value: true });
      const head = await driver.head(`${prefix}b`);
      expect(head.ok && head.value).toMatchObject({
        size: 5,
        created: 42,
        contentType: "text/plain",
      });
      expect(await driver.copy(`${prefix}missing`, `${prefix}c`)).toEqual({
        ok: true,
        value: false,
      });
    });

    it("answers unavailable when the binding fails", async () => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a bucket whose one used call fails
      const broken = { head: () => Promise.reject(new Error("down")) } as unknown as R2Bucket;
      expect(await createR2Driver({ bucket: broken }).head("x")).toEqual({
        ok: false,
        failure: "unavailable",
      });
    });
  });
};
