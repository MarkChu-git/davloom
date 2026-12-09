// Splits the website's Playwright specs over the shards of the `site` job by measured duration.
//
// Playwright's own `--shard` cuts the list of test groups into blocks of equal COUNT, so a block of
// WebKit tests takes several times as long as a block of Chromium tests. Here a unit is one spec
// file in one project, its weight is the seconds it took in CI (site-weights.json), and the units
// go to the shards by longest-processing-time-first: the heaviest unit to the lightest shard, until
// none is left. playwright.site.config.ts reads SITE_SHARD=<current>/<total> and keeps only the
// units of that shard, so one `playwright test` runs exactly the shard.

/** The seconds a spec file took in one project, and how many of them its Chinese tests took. */
export interface Weight {
  readonly seconds: number;
  readonly zh: number;
}

/** project name -> spec file -> weight. */
export type Weights = Readonly<Record<string, Readonly<Record<string, Weight>>>>;

/** Which tests of a spec file a unit holds: all, the Chinese ones, or the others. */
export type Part = "all" | "zh" | "rest";

export interface Unit {
  readonly project: string;
  readonly file: string;
  readonly part: Part;
}

export interface Shard {
  readonly current: number;
  readonly total: number;
}

/**
 * Playwright matches `grep` against the project, the file, every title above the test and its own
 * title, joined by spaces. A Chinese test names a page under /zh or the language zh-CN. Both halves
 * of a split file are this pattern and its inverse, so together they are the whole file, whatever
 * the titles say; the pattern only decides how evenly the halves weigh.
 */
export const ZH = /\/zh(?:\/|\b)|zh-CN/;

/** The weight of a unit nobody measured yet: the median of the measured ones. */
const medianSeconds = (weights: Weights): number => {
  const all = Object.values(weights)
    .flatMap((files) => Object.values(files).map((weight) => weight.seconds))
    .toSorted((a, b) => a - b);
  return all[Math.floor(all.length / 2)] ?? 1;
};

const weightOf = (weights: Weights, project: string, file: string): Weight =>
  weights[project]?.[file] ?? { seconds: medianSeconds(weights), zh: 0 };

const keyOf = (unit: Unit): string => `${unit.project}\u0000${unit.file}\u0000${unit.part}`;

/**
 * Assigns every (project, file) pair to one shard, or the two halves of it to two. A pair that
 * alone takes more than half of an ideal shard (the total over the shard count) is split in halves
 * by language, so that no shard is stuck with one unit that is longer than the ideal shard. Equal
 * weights go in the order of the unit's key, so the same input gives the same plan everywhere.
 */
export const planShards = (
  pairs: readonly { readonly project: string; readonly file: string }[],
  weights: Weights,
  total: number,
): Unit[][] => {
  const measured = pairs.map((pair) => ({
    ...pair,
    ...weightOf(weights, pair.project, pair.file),
  }));
  const ideal = measured.reduce((sum, pair) => sum + pair.seconds, 0) / total;
  const units = measured.flatMap((pair): { unit: Unit; seconds: number }[] => {
    const whole = { project: pair.project, file: pair.file };
    const splittable = pair.seconds > ideal / 2 && pair.zh > 0 && pair.zh < pair.seconds;
    return splittable
      ? [
          { unit: { ...whole, part: "zh" }, seconds: pair.zh },
          { unit: { ...whole, part: "rest" }, seconds: pair.seconds - pair.zh },
        ]
      : [{ unit: { ...whole, part: "all" }, seconds: pair.seconds }];
  });
  units.sort((a, b) => b.seconds - a.seconds || (keyOf(a.unit) < keyOf(b.unit) ? -1 : 1));
  const loads = Array.from({ length: total }, () => 0);
  const shards: Unit[][] = Array.from({ length: total }, () => []);
  for (const { unit, seconds } of units) {
    let lightest = 0;
    for (let index = 1; index < total; index++) {
      if ((loads[index] ?? 0) < (loads[lightest] ?? 0)) lightest = index;
    }
    loads[lightest] = (loads[lightest] ?? 0) + seconds;
    shards[lightest]?.push(unit);
  }
  return shards;
};

/** The seconds of each shard of a plan, from the weights the plan was made with. */
export const shardSeconds = (shards: readonly (readonly Unit[])[], weights: Weights): number[] => {
  return shards.map((units) =>
    units.reduce((sum, unit) => {
      const weight = weightOf(weights, unit.project, unit.file);
      const share =
        unit.part === "all"
          ? weight.seconds
          : unit.part === "zh"
            ? weight.zh
            : weight.seconds - weight.zh;
      return sum + share;
    }, 0),
  );
};

/** `3/16` is the third of sixteen shards; nothing at all means every test runs. */
export const parseShard = (value: string | undefined): Shard | undefined => {
  if (value === undefined || value === "") return undefined;
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value);
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (!match || current > total) {
    throw new Error(`SITE_SHARD takes <shard>/<shards>, such as 3/16, not "${value}"`);
  }
  return { current, total };
};

export interface ShardProject {
  /** The project's name, with `~zh` or `~rest` after it when the project holds half of a file. */
  readonly name: string;
  readonly base: string;
  readonly testMatch: string[];
  readonly grep?: RegExp;
  readonly grepInvert?: RegExp;
}

/**
 * The projects one shard runs: each project keeps the files assigned to it, a file that was split
 * moves to a project of its half, and a project with nothing to run is dropped.
 */
export const projectsForShard = (
  projects: readonly { readonly name: string; readonly testMatch: readonly string[] }[],
  weights: Weights,
  shard: Shard,
): ShardProject[] => {
  const pairs = projects.flatMap(({ name, testMatch }) =>
    testMatch.map((file) => ({ project: name, file })),
  );
  const units = planShards(pairs, weights, shard.total)[shard.current - 1] ?? [];
  return projects.flatMap(({ name }) =>
    (["all", "zh", "rest"] as const).flatMap((part): ShardProject[] => {
      const files = units
        .filter((unit) => unit.project === name && unit.part === part)
        .map((unit) => unit.file);
      if (files.length === 0) return [];
      return [
        {
          name: part === "all" ? name : `${name}~${part}`,
          base: name,
          testMatch: files,
          ...(part === "zh" ? { grep: ZH } : {}),
          ...(part === "rest" ? { grepInvert: ZH } : {}),
        },
      ];
    }),
  );
};
