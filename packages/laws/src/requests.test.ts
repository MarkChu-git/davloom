import { describe, expect, it } from "vitest";
import {
  ifRangeValid,
  lockTimeout,
  transferGate,
  type DepthHeader,
  type RangeValidator,
  type TimeoutRequest,
  type TransferGate,
} from "./requests";

const DEPTHS: readonly DepthHeader[] = ["absent", "0", "1", "infinity", "malformed"];

// RFC 4918 §9.8.3 and §9.9.3: COPY takes Depth 0 and infinity, MOVE only infinity; a missing
// Depth means infinity. §10.6: Overwrite is T or F. Transcribed apart from the Bend module.
const gateOracle = (overwriteValid: boolean, depth: DepthHeader, move: boolean): TransferGate => {
  if (!overwriteValid) return "refused";
  if (depth === "infinity" || depth === "absent") return "deep";
  if (depth === "0" && !move) return "shallow";
  return "refused";
};

describe("transferGate", () => {
  for (const overwriteValid of [false, true])
    for (const depth of DEPTHS)
      for (const move of [false, true])
        it(`overwrite ${overwriteValid ? "valid" : "invalid"}, depth ${depth}, ${move ? "MOVE" : "COPY"}`, () => {
          expect(transferGate(overwriteValid, depth, move)).toBe(
            gateOracle(overwriteValid, depth, move),
          );
        });

  it.each(DEPTHS)("MOVE with depth %s is never shallow", (depth) => {
    expect(transferGate(true, depth, true)).not.toBe("shallow");
  });
});

const BOOLS = [false, true];
const validators: RangeValidator[] = [];
for (const tagged of BOOLS)
  for (const wildcard of BOOLS)
    for (const single of BOOLS)
      for (const weak of BOOLS)
        for (const tagEqual of BOOLS)
          for (const dateEqual of BOOLS)
            validators.push({ tagged, wildcard, single, weak, tagEqual, dateEqual });

describe("ifRangeValid (RFC 9110 §13.1.5)", () => {
  it.each(validators)("%j", (v) => {
    const expected = v.tagged ? !v.wildcard && v.single && !v.weak && v.tagEqual : v.dateEqual;
    expect(ifRangeValid(v)).toBe(expected);
  });

  const base: RangeValidator = {
    tagged: true,
    wildcard: false,
    single: true,
    weak: false,
    tagEqual: true,
    dateEqual: false,
  };
  it.each([
    ["a strong matching tag", base, true],
    ["a weak matching tag", { ...base, weak: true }, false],
    ["a different tag", { ...base, tagEqual: false }, false],
    ["a list of tags", { ...base, single: false }, false],
    ["the wildcard", { ...base, wildcard: true }, false],
    ["a date that equals Last-Modified", { ...base, tagged: false, dateEqual: true }, true],
    ["a date that differs", { ...base, tagged: false, tagEqual: true }, false],
  ] as const)("%s: %s", (_name, validator, expected) => {
    expect(ifRangeValid(validator)).toBe(expected);
  });
});

// RFC 4918 §10.7 and the server's cap: no or infinite request gets the cap; Second-n gets n, but
// at least one second and at most the cap.
const timeoutOracle = (request: TimeoutRequest, max: number): number =>
  typeof request === "number" ? Math.max(1, Math.min(request, max)) : max;

describe("lockTimeout", () => {
  const requests: TimeoutRequest[] = [
    "absent",
    "infinite",
    0,
    1,
    2,
    59,
    60,
    61,
    3599,
    3600,
    3601,
    86400,
    2 ** 48,
    1e22,
  ];
  for (const max of [1, 2, 60, 3600, 86400, 2 ** 40])
    for (const request of requests)
      it(`${String(request)} under a cap of ${max}`, () => {
        expect(lockTimeout(request, max)).toBe(timeoutOracle(request, max));
      });

  it("never answers less than a second to Second-n, nor more than the cap", () => {
    for (let n = 0; n <= 130; n++)
      for (const max of [1, 5, 60, 100]) {
        const seconds = lockTimeout(n, max);
        expect(seconds).toBeGreaterThanOrEqual(1);
        expect(seconds).toBeLessThanOrEqual(max);
      }
  });

  it.each([-1, 1.5, Number.NaN, 2 ** 48])("refuses the cap %s", (max) => {
    expect(() => lockTimeout("absent", max)).toThrow(RangeError);
  });
});
