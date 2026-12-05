// The test runs on Bun SQLite, so it needs Bun's types; the package itself keeps `types: []`.
/// <reference types="bun" />
import { Database } from "bun:sqlite";
import { createBunSqliteDatabase, migrateBunSqliteDatabase } from "@davloom/database/bun-sqlite";
import { describe, expect, it } from "vitest";
import { createAttempts, LOCK_MS, MAX_ATTEMPTS } from "./attempts";

// The upsert of `take` against the executable spec of formal/fstar/auth-scope/Arith.fst (`take_row`),
// over random attempt times that include a clock that goes backwards and gaps on both sides of
// LOCK_MS.

interface Row {
  count: number;
  last: number;
}

/** Arith.fst take_row and take_none. */
const spec = (row: Row | undefined, now: number): { passes: boolean; row: Row } => {
  if (row === undefined) return { passes: true, row: { count: 1, last: now } };
  const expired = now - row.last >= LOCK_MS;
  const count = expired ? 1 : row.count + 1;
  const last = expired || row.count < MAX_ATTEMPTS ? now : row.last;
  return { passes: count <= MAX_ATTEMPTS, row: { count, last } };
};

/** A small deterministic generator, so a failure repeats. */
const generator = (seed: number) => {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

const START = 1_800_000_000_000;
// Steps around the lock: tiny, just under, exactly, just over, and backwards.
const STEPS = [0, 1, 1000, LOCK_MS - 1, LOCK_MS, LOCK_MS + 1, 3 * LOCK_MS, -1, -LOCK_MS, -5000];

describe("attempts.take against its spec", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    "seed %i: 300 attempts decide as the spec does",
    async (seed) => {
      const db = createBunSqliteDatabase(new Database(":memory:"));
      migrateBunSqliteDatabase(db);
      const attempts = createAttempts(db);
      const random = generator(seed);
      let row: Row | undefined;
      let now = START;
      let passed = 0;
      for (let index = 0; index < 300; index += 1) {
        // Mostly small steps so that counts build up, sometimes a boundary step.
        const step =
          random() < 0.6
            ? Math.floor(random() * 3000)
            : (STEPS[Math.floor(random() * STEPS.length)] ?? 0);
        now += step;
        const expected = spec(row, now);
        const actual = await attempts.take("u", now);
        expect(actual, `attempt ${index} at ${now} after ${JSON.stringify(row)}`).toBe(
          expected.passes,
        );
        row = expected.row;
        if (actual) passed += 1;
        // A success clears the count now and then, as a correct proof does.
        if (random() < 0.03) {
          await attempts.clear("u");
          row = undefined;
        }
      }
      expect(passed).toBeGreaterThan(0);
    },
  );

  it("lets MAX_ATTEMPTS through at one instant, then refuses until LOCK_MS after the last", async () => {
    const db = createBunSqliteDatabase(new Database(":memory:"));
    migrateBunSqliteDatabase(db);
    const attempts = createAttempts(db);
    const results: boolean[] = [];
    for (let index = 0; index < MAX_ATTEMPTS + 3; index += 1) {
      results.push(await attempts.take("u", START));
    }
    expect(results).toEqual([...Array(MAX_ATTEMPTS).fill(true), false, false, false]);
    // A clock that went back leaves the lock where it was.
    expect(await attempts.take("u", START - LOCK_MS)).toBe(false);
    expect(await attempts.take("u", START + LOCK_MS - 1)).toBe(false);
    expect(await attempts.take("u", START + LOCK_MS)).toBe(true);
  });
});
