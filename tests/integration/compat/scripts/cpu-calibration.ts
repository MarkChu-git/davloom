// Lighthouse slows the CPU by a fixed factor of the machine it runs on (4x with the mobile preset),
// so the same page on a slower CI runner is measured on a slower emulated phone: GitHub's runners
// span about 2000 to 4000 in Lighthouse's benchmark index, and the mobile Total Blocking Time of
// the same build moved by up to four times with it. Lighthouse's docs ("Calibrating the CPU
// slowdown", docs/throttling.md) say to set the slowdown from the benchmark index instead; this
// scales the preset's factor by how fast the machine is next to a fixed reference, so every runner
// emulates the same device: the one the preset gives on a runner whose index is the reference.

/**
 * The benchmark index of the machine whose preset factors count as they are: a typical GitHub
 * runner, measured by the reports of 2026-12-11 (its indexes ranged from about 1980 to 4010, most
 * near 2850).
 */
export const REFERENCE_BENCHMARK_INDEX = 2850;

/**
 * How far the factor may move from the preset's, either way. A benchmark index outside these bounds
 * (below about 1400 or above 5700) is not a runner of the kind measured, and the result says so.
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
  /** Whether the index lay outside the bounds, so the factor stopped at one of them. */
  readonly clamped: boolean;
}

/**
 * The CPU slowdown that makes a machine with `benchmarkIndex` emulate the device the preset's
 * `presetMultiplier` gives on the reference machine: a machine twice as fast is slowed twice as
 * much. The factor stays within MAX_SCALE of the preset's either way.
 */
export const calibrate = (presetMultiplier: number, benchmarkIndex: number): Calibration => {
  if (!(presetMultiplier > 0) || !Number.isFinite(presetMultiplier)) {
    throw new Error(`A CPU slowdown must be a positive number, not ${presetMultiplier}`);
  }
  if (!(benchmarkIndex > 0) || !Number.isFinite(benchmarkIndex)) {
    throw new Error(`A benchmark index must be a positive number, not ${benchmarkIndex}`);
  }
  const scale = benchmarkIndex / REFERENCE_BENCHMARK_INDEX;
  const bounded = Math.min(MAX_SCALE, Math.max(1 / MAX_SCALE, scale));
  return {
    benchmarkIndex,
    cpuSlowdownMultiplier: Math.round(presetMultiplier * bounded * 100) / 100,
    clamped: bounded !== scale,
  };
};
