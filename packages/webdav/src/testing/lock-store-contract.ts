import type { Path } from "@davloom/core";
import { describe, expect, it } from "vitest";
import { GUARD_MS, type Lock, type LockStore } from "../locks";

// The contract of a LockStore's write guards and bulk removal, which every store passes: the memory
// store of the engine and the SQL store on dav_locks.

export interface LockStoreContractOptions {
  /** A fresh, empty store for each test. */
  readonly make: () => LockStore | Promise<LockStore>;
}

const NOW = 1_000_000;

const lock = (token: string, root: Path, overrides: Partial<Lock> = {}): Lock => ({
  token,
  root,
  depth: "infinity",
  scope: "exclusive",
  owner: "",
  timeout: 600,
  expires: NOW + 600_000,
  ...overrides,
});

const tokens = async (store: LockStore, path: Path) =>
  (await store.covering(path, { descendants: true, now: NOW }))
    .map((held) => held.token)
    .toSorted();

export const lockStoreContract = (adapter: string, { make }: LockStoreContractOptions) => {
  describe(`lock store contract: ${adapter}`, () => {
    it.each<[string, Path, boolean, Lock, string[], boolean]>([
      // [what, path to check, descendants, existing lock, submitted tokens, whether the guard holds]
      ["a lock on the path", ["f"], false, lock("L", ["f"], { depth: "0" }), [], false],
      ["the same lock, its token submitted", ["f"], false, lock("L", ["f"]), ["L"], true],
      ["a lock on another token submitted", ["f"], false, lock("L", ["f"]), ["other"], false],
      ["a deep lock above", ["d", "f"], false, lock("L", ["d"]), [], false],
      ["a shallow lock above", ["d", "f"], false, lock("L", ["d"], { depth: "0" }), [], true],
      ["a lock below, descendants not asked", ["d"], false, lock("L", ["d", "f"]), [], true],
      ["a lock below, descendants asked", ["d"], true, lock("L", ["d", "f"]), [], false],
      ["a lock below, submitted", ["d"], true, lock("L", ["d", "f"]), ["L"], true],
      ["a lock apart", ["g"], true, lock("L", ["f"]), [], true],
      ["a shared lock on the path", ["f"], false, lock("L", ["f"], { scope: "shared" }), [], false],
      ["a lock that ran out", ["f"], false, lock("L", ["f"], { expires: NOW }), [], true],
    ])("guards against %s: %s", async (_, path, descendants, existing, submitted, holds) => {
      const store = await make();
      await store.create(existing, NOW - 1);
      const guard = await store.guard([{ path, descendants }], new Set(submitted), NOW);
      expect(guard !== null).toBe(holds);
    });

    it("guards several paths at once, all or none", async () => {
      const store = await make();
      await store.create(lock("L", ["b"], { depth: "0" }), NOW);
      expect(
        await store.guard(
          [
            { path: ["a"], descendants: false },
            { path: ["b"], descendants: false },
          ],
          new Set(),
          NOW,
        ),
      ).toBeNull();
      // Nothing was left behind by the refused guard.
      expect(await store.create(lock("M", ["a"]), NOW)).toBe(true);
    });

    it.each<[string, Path, boolean, Lock, boolean]>([
      // [what, guarded path, descendants, lock asked for, whether the store stores it]
      ["the guarded path", ["f"], false, lock("N", ["f"], { depth: "0" }), false],
      [
        "a shared lock on the guarded path",
        ["f"],
        false,
        lock("N", ["f"], { scope: "shared" }),
        false,
      ],
      ["a deep lock above", ["d", "f"], false, lock("N", ["d"]), false],
      ["a shallow lock above", ["d", "f"], false, lock("N", ["d"], { depth: "0" }), true],
      ["a lock below the path, descendants not guarded", ["d"], false, lock("N", ["d", "f"]), true],
      ["a lock below the path, descendants guarded", ["d"], true, lock("N", ["d", "f"]), false],
      ["a lock apart", ["d"], true, lock("N", ["e"]), true],
    ])("keeps a lock on %s from being stored: %s", async (_, path, descendants, wanted, stored) => {
      const store = await make();
      expect(await store.guard([{ path, descendants }], new Set(), NOW)).not.toBeNull();
      expect(await store.create(wanted, NOW)).toBe(stored);
    });

    it("stores the lock once the guard is released", async () => {
      const store = await make();
      const guard = await store.guard([{ path: ["f"], descendants: false }], new Set(), NOW);
      expect(await store.create(lock("N", ["f"]), NOW)).toBe(false);
      await guard?.release();
      expect(await store.create(lock("N", ["f"]), NOW)).toBe(true);
    });

    it("stops guarding when it runs out, and not before", async () => {
      const store = await make();
      await store.guard([{ path: ["f"], descendants: false }], new Set(), NOW);
      expect(
        await store.create(lock("N", ["f"], { expires: NOW + GUARD_MS * 2 }), NOW + GUARD_MS - 1),
      ).toBe(false);
      expect(
        await store.create(lock("N", ["f"], { expires: NOW + GUARD_MS * 2 }), NOW + GUARD_MS),
      ).toBe(true);
    });

    it("never shows as a lock, and never refuses another guard or a lock it does not cover", async () => {
      const store = await make();
      const first = await store.guard([{ path: ["d"], descendants: true }], new Set(), NOW);
      const second = await store.guard([{ path: ["d", "f"], descendants: false }], new Set(), NOW);
      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      expect(await tokens(store, [])).toEqual([]);
      expect(await store.create(lock("N", ["x"]), NOW)).toBe(true);
      expect(await tokens(store, [])).toEqual(["N"]);
    });

    it("lets a guard of the lock's own holder pass while other locks are guarded against", async () => {
      const store = await make();
      await store.create(lock("L", ["d"]), NOW);
      const guard = await store.guard(
        [{ path: ["d", "f"], descendants: false }],
        new Set(["L"]),
        NOW,
      );
      expect(guard).not.toBeNull();
      // The existing lock still conflicts with a new one, guard or not.
      expect(await store.create(lock("N", ["d", "f"]), NOW)).toBe(false);
    });

    it("removes the locks of the tokens it is given, and no others", async () => {
      const store = await make();
      for (const [token, root] of [
        ["a", ["a"]],
        ["ab", ["a", "b"]],
        ["c", ["c"]],
      ] as const) {
        await store.create(lock(token, [...root], { depth: "0" }), NOW);
      }
      await store.removeMany(["a", "missing", "ab"]);
      expect(await tokens(store, [])).toEqual(["c"]);
      await store.removeMany([]);
      expect(await tokens(store, [])).toEqual(["c"]);
    });

    it("removes more tokens than a statement binds", async () => {
      const store = await make();
      const many = Array.from({ length: 250 }, (_, index) => `t${index}`);
      for (const token of many) await store.create(lock(token, [token], { depth: "0" }), NOW);
      await store.removeMany(many.slice(0, 240));
      expect(await tokens(store, [])).toEqual(many.slice(240).toSorted());
    });
  });
};
