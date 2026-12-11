// Lighthouse slows the CPU by a fixed factor of the machine it runs on (4x with the mobile preset),
// so the same page on a slower CI runner is measured on a slower emulated phone: GitHub's runners
// span about 1900 to 4000 in Lighthouse's benchmark index, and on the slow ones the mobile Total
// Blocking Time of the same build was up to three times that of a typical runner. Lighthouse's docs
// ("Calibrating the CPU slowdown", docs/throttling.md) say to lower the slowdown on a weaker
// machine; this lowers the preset's factor on a runner slower than the reference, so it emulates
// the device the preset gives on the reference.
//
// The factor is never raised on a faster runner. Raising it in proportion to the index (5x at an
// index of 3500) doubled the Total Blocking Time there, while runners up to an index of about 4000
// give at the preset's 4x the same or less than the reference does: above the reference, the index
// does not predict how fast a page runs. Lighthouse's calculator, an affine rule for an absolute
// Moto G4 target (3x at 1300 plus 1x per 233), would raise it further still.
//
// Below the reference, page work slows down faster than the index: fitted to 10 runs of indexes
// 2000 to 2550 at factors 2.9x to 4x (TBT summed over the website's five pages, against runners of
// about 2850 at 4x), the work a page does grows as the index to the power -1.6.

/**
 * The benchmark index of the machine whose preset factors count as they are: a typical GitHub
 * runner, measured by the reports of 2026-12-11 (its indexes ranged from about 1900 to 4000, most
 * near 2850).
 */
export const REFERENCE_BENCHMARK_INDEX = 2850;

/** How much faster than the index page work slows down below the reference (see above). */
export const SLOWDOWN_EXPONENT = 1.6;

/**
 * How far the factor may go below the preset's. An index that would need more (below about 1850)
 * is not a runner of the kind measured, and the result says so.
 */
export const MAX_SCALE = 2;

/** The median of a list of numbers, the mean of the middle two for an even count. */
export const median = (values: readonly number[]): number => {
  if (values.length === 0) throw new Error("The median of no values is undefined");
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

export interface Calibration {
  /** The benchmark index the factor was set from. */
  readonly benchmarkIndex: number;
  /** The CPU slowdown Lighthouse is given, rounded to two decimals. */
  readonly cpuSlowdownMultiplier: number;
  /** Whether the index lay below the bound, so the factor stopped at it. */
  readonly clamped: boolean;
}

/**
 * The CPU slowdown that makes a machine with `benchmarkIndex` emulate the device the preset's
 * `presetMultiplier` gives on the reference machine: the preset's factor on the reference or a
 * faster machine, and on a slower one the factor times (index / reference) ^ SLOWDOWN_EXPONENT,
 * down to the preset's divided by MAX_SCALE.
 */
export const calibrate = (presetMultiplier: number, benchmarkIndex: number): Calibration => {
  if (!(presetMultiplier > 0) || !Number.isFinite(presetMultiplier)) {
    throw new Error(`A CPU slowdown must be a positive number, not ${presetMultiplier}`);
  }
  if (!(benchmarkIndex > 0) || !Number.isFinite(benchmarkIndex)) {
    throw new Error(`A benchmark index must be a positive number, not ${benchmarkIndex}`);
  }
  const scale = Math.min(1, (benchmarkIndex / REFERENCE_BENCHMARK_INDEX) ** SLOWDOWN_EXPONENT);
  const bounded = Math.max(1 / MAX_SCALE, scale);
  return {
    benchmarkIndex,
    cpuSlowdownMultiplier: Math.round(presetMultiplier * bounded * 100) / 100,
    clamped: bounded !== scale,
  };
};
