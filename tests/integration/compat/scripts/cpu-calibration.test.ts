import { describe, expect, it } from "vitest";
import {
  MAX_SCALE,
  REFERENCE_BENCHMARK_INDEX,
  SLOWDOWN_EXPONENT,
  calibrate,
  median,
} from "./cpu-calibration";

describe("calibrate", () => {
  it.each([
    // The reference machine keeps the preset's factor.
    [4, REFERENCE_BENCHMARK_INDEX, 4, false],
    [1, REFERENCE_BENCHMARK_INDEX, 1, false],
    // Slower runners of 2026-12-11 are slowed less, faster than linearly with the index.
    [4, 1978.5, 2.23, false],
    [4, 2100, 2.45, false],
    [4, 2532, 3.31, false],
    [1, 2000, 0.57, false],
    // Faster runners keep the preset's factor: it is never raised.
    [4, 3789, 4, false],
    [4, 20_000, 4, false],
    // Below the bound the factor stops at it.
    [4, 1848, 2, false],
    [4, 1800, 2, true],
    [4, 500, 2, true],
    [1, 100, 0.5, true],
  ])(
    "gives preset %d on index %d a slowdown of %d (clamped: %s)",
    (preset, index, factor, clamped) => {
      expect(calibrate(preset, index)).toEqual({
        benchmarkIndex: index,
        cpuSlowdownMultiplier: factor,
        clamped,
      });
    },
  );

  it("emulates the same device on every slower machine within the bound", () => {
    // Below the reference, the work a page does grows as the index to the power -SLOWDOWN_EXPONENT:
    // slowed by the calibrated factor, it takes as long as on the reference at the preset's.
    const floor = REFERENCE_BENCHMARK_INDEX * (1 / MAX_SCALE) ** (1 / SLOWDOWN_EXPONENT);
    for (let index = Math.ceil(floor); index <= REFERENCE_BENCHMARK_INDEX; index += 23) {
      const work = (REFERENCE_BENCHMARK_INDEX / index) ** SLOWDOWN_EXPONENT;
      expect(work * calibrate(4, index).cpuSlowdownMultiplier).toBeCloseTo(4, 1);
    }
  });

  it("never raises the factor, and never lowers it as the machine gets faster", () => {
    let previous = 0;
    for (let index = 100; index <= 10_000; index += 7) {
      const { cpuSlowdownMultiplier } = calibrate(4, index);
      expect(cpuSlowdownMultiplier).toBeLessThanOrEqual(4);
      expect(cpuSlowdownMultiplier).toBeGreaterThanOrEqual(previous);
      previous = cpuSlowdownMultiplier;
    }
  });

  it.each([
    [0, 2850],
    [-4, 2850],
    [Number.NaN, 2850],
    [4, 0],
    [4, Number.POSITIVE_INFINITY],
    [4, Number.NaN],
  ])("refuses preset %d with index %d", (preset, index) => {
    expect(() => calibrate(preset, index)).toThrow(/positive number/);
  });
});

describe("median", () => {
  it.each([
    [[3], 3],
    [[3, 1, 2], 2],
    [[4, 1, 3, 2], 2.5],
    [[2000, 2600, 2100], 2100],
  ])("of %j is %d", (values, expected) => {
    expect(median(values)).toBe(expected);
  });

  it("refuses an empty list", () => {
    expect(() => median([])).toThrow();
  });
});
