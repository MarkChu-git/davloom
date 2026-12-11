import { describe, expect, it } from "vitest";
import { MAX_SCALE, REFERENCE_BENCHMARK_INDEX, calibrate, median } from "./cpu-calibration";

describe("calibrate", () => {
  it.each([
    // The reference machine keeps the preset's factor.
    [4, REFERENCE_BENCHMARK_INDEX, 4, false],
    [1, REFERENCE_BENCHMARK_INDEX, 1, false],
    // The runners of 2026-12-11: slower ones are slowed less, faster ones more.
    [4, 1978.5, 2.78, false],
    [4, 2532, 3.55, false],
    [4, 3789, 5.32, false],
    [1, 2000, 0.7, false],
    // Outside the bounds the factor stops at them.
    [4, REFERENCE_BENCHMARK_INDEX / MAX_SCALE, 2, false],
    [4, REFERENCE_BENCHMARK_INDEX * MAX_SCALE, 8, false],
    [4, 500, 2, true],
    [4, 20_000, 8, true],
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

  it("emulates the same device on every machine within the bounds", () => {
    // The work a page does is inversely proportional to the index: slowed, it takes as long.
    for (let index = 1500; index <= 5600; index += 37) {
      const work = 1000 / index;
      const emulated = work * calibrate(4, index).cpuSlowdownMultiplier;
      expect(emulated).toBeCloseTo((1000 / REFERENCE_BENCHMARK_INDEX) * 4, 2);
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
