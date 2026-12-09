import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  parseShard,
  planShards,
  projectsForShard,
  shardSeconds,
  ZH,
  type Unit,
  type Weight,
  type Weights,
} from "./plan";
import { formatWeights, weightsFromReport } from "./weights";

const keyOf = ({ project, file, part }: Unit) => `${project} ${file} ${part}`;
const loadsOf = (shards: readonly (readonly Unit[])[], weights: Weights) =>
  shardSeconds(shards, weights);

describe("parseShard", () => {
  it.each([
    ["3/16", { current: 3, total: 16 }],
    ["1/1", { current: 1, total: 1 }],
    ["16/16", { current: 16, total: 16 }],
    [undefined, undefined],
    ["", undefined],
  ])("reads %j as %j", (value, shard) => {
    expect(parseShard(value)).toEqual(shard);
  });

  it.each(["0/16", "17/16", "3", "3/", "/16", "a/b", "3/0", "-1/4", "1/2/3", " 1/2", "01/2"])(
    "refuses %j",
    (value) => {
      expect(() => parseShard(value)).toThrow("SITE_SHARD takes");
    },
  );
});

describe("ZH", () => {
  it.each([
    ["site-desktop a11y.spec.ts axe /zh/docs/security", true],
    ["site-desktop a11y.spec.ts axe /zh", true],
    ["site-desktop language.spec.ts in zh-CN", true],
    ["site-desktop pages.spec.ts /docs/security", false],
    ["site-desktop pages.spec.ts /", false],
    ["site-desktop pages.spec.ts /docs/zhang", false],
  ])("%s -> %j", (title, matches) => {
    expect(ZH.test(title)).toBe(matches);
  });
});

describe("planShards", () => {
  const table: Weights = {
    a: { "x.spec.ts": { seconds: 100, zh: 40 }, "y.spec.ts": { seconds: 10, zh: 5 } },
    b: { "x.spec.ts": { seconds: 60, zh: 0 }, "y.spec.ts": { seconds: 30, zh: 10 } },
  };
  const cases = [
    { project: "a", file: "x.spec.ts" },
    { project: "a", file: "y.spec.ts" },
    { project: "b", file: "x.spec.ts" },
    { project: "b", file: "y.spec.ts" },
  ];

  it("puts the heaviest unit first and each next one on the lightest shard", () => {
    // The ideal shard is 100 s: a/x (100 s) is above half of it and splits, the others do not.
    const plan = planShards(cases, table, 2);
    // a/x splits into 60 s and 40 s; the 60 s halves go first, the one whose key is first on shard 1.
    expect(plan.map((units) => units.map(keyOf))).toEqual([
      ["a x.spec.ts rest", "a x.spec.ts zh"],
      ["b x.spec.ts all", "b y.spec.ts all", "a y.spec.ts all"],
    ]);
    expect(loadsOf(plan, table)).toEqual([100, 100]);
  });

  it("gives a unit nobody measured the median weight, whole", () => {
    const plan = planShards([...cases, { project: "c", file: "new.spec.ts" }], table, 2);
    const flat = plan.flat();
    expect(flat.filter((unit) => unit.project === "c")).toEqual([
      { project: "c", file: "new.spec.ts", part: "all" },
    ]);
    // The median of 100, 10, 60 and 30 seconds is 60.
    expect(loadsOf(plan, table).reduce((a, b) => a + b, 0)).toBe(200 + 60);
  });

  it("does not split a unit that has no Chinese tests, or only Chinese tests", () => {
    const plan = planShards(
      [
        { project: "a", file: "x.spec.ts" },
        { project: "b", file: "x.spec.ts" },
      ],
      {
        a: { "x.spec.ts": { seconds: 100, zh: 0 } },
        b: { "x.spec.ts": { seconds: 100, zh: 100 } },
      },
      4,
    );
    expect(plan.flat().map((unit) => unit.part)).toEqual(["all", "all"]);
  });

  it("leaves a shard empty when there are fewer units than shards", () => {
    const plan = planShards(cases.slice(0, 1), table, 3);
    expect(plan.map((units) => units.length).toSorted((a, b) => a - b)).toEqual([0, 1, 1]);
  });

  const arbitrary = fc
    .record({
      total: fc.integer({ min: 1, max: 20 }),
      files: fc.uniqueArray(fc.constantFrom("a", "b", "c", "d", "e", "f", "g", "h"), {
        minLength: 1,
        maxLength: 8,
      }),
      projects: fc.uniqueArray(fc.constantFrom("p1", "p2", "p3", "p4"), {
        minLength: 1,
        maxLength: 4,
      }),
      measured: fc.array(
        fc.record({
          seconds: fc.integer({ min: 0, max: 5000 }).map((tenths) => tenths / 10),
          share: fc.double({ min: 0, max: 1, noNaN: true }),
        }),
        { minLength: 32, maxLength: 32 },
      ),
      keepFraction: fc.integer({ min: 0, max: 10 }),
    })
    .map(({ total, files, projects, measured, keepFraction }) => {
      const pairs = projects.flatMap((project) => files.map((file) => ({ project, file })));
      const weights: Record<string, Record<string, Weight>> = {};
      pairs.forEach(({ project, file }, index) => {
        // Some units are left out, as a new spec would be.
        if (index % 10 >= keepFraction) return;
        const { seconds, share } = measured[index % measured.length] ?? { seconds: 1, share: 0 };
        weights[project] = {
          ...weights[project],
          [file]: { seconds, zh: Math.round(seconds * share * 10) / 10 },
        };
      });
      return { total, pairs, weights };
    });

  it("runs every pair exactly once, whole or in its two halves", () => {
    fc.assert(
      fc.property(arbitrary, ({ total, pairs, weights }) => {
        const plan = planShards(pairs, weights, total);
        expect(plan).toHaveLength(total);
        const seen = new Map<string, Unit["part"][]>();
        for (const unit of plan.flat()) {
          const key = `${unit.project} ${unit.file}`;
          seen.set(key, [...(seen.get(key) ?? []), unit.part]);
        }
        expect([...seen.keys()].toSorted()).toEqual(
          pairs.map(({ project, file }) => `${project} ${file}`).toSorted(),
        );
        for (const parts of seen.values()) {
          expect(parts.toSorted()).toSatisfy((sorted: string[]) =>
            ["all", "rest,zh"].includes(sorted.join(",")),
          );
        }
      }),
    );
  });

  it("keeps every shard within the ideal shard plus its largest unit, and loses no second", () => {
    fc.assert(
      fc.property(arbitrary, ({ total, pairs, weights }) => {
        const plan = planShards(pairs, weights, total);
        const loads = loadsOf(plan, weights);
        const all = loads.reduce((a, b) => a + b, 0);
        const largest = Math.max(
          0,
          ...plan.flat().map((unit) => loadsOf([[unit]], weights)[0] ?? 0),
        );
        expect(Math.max(...loads)).toBeLessThanOrEqual(all / total + largest + 1e-6);
        // The seconds of the plan are the seconds of the pairs: splitting a file cost nothing.
        const expected = pairs.reduce((sum, { project, file }) => {
          const known = weights[project]?.[file];
          return sum + (known?.seconds ?? Number.NaN);
        }, 0);
        if (!Number.isNaN(expected)) expect(all).toBeCloseTo(expected, 6);
      }),
    );
  });

  it("gives the same plan for the same pairs in any order", () => {
    fc.assert(
      fc.property(
        arbitrary,
        fc.integer({ min: 0, max: 1000 }),
        ({ total, pairs, weights }, rotation) => {
          const rotated = pairs.map((_, index) => pairs[(index + rotation) % pairs.length]);
          expect(
            planShards(
              rotated.filter((pair) => pair !== undefined),
              weights,
              total,
            ),
          ).toEqual(planShards(pairs, weights, total));
        },
      ),
    );
  });
});

describe("projectsForShard", () => {
  const projects = [
    { name: "p", testMatch: ["x.spec.ts", "y.spec.ts"] },
    { name: "q", testMatch: ["x.spec.ts"] },
  ];
  const weights: Weights = {
    p: { "x.spec.ts": { seconds: 100, zh: 50 }, "y.spec.ts": { seconds: 1, zh: 0 } },
    q: { "x.spec.ts": { seconds: 1, zh: 0 } },
  };

  it("names a project of half a file after its project, and drops a project with nothing to run", () => {
    expect(projectsForShard(projects, weights, { current: 1, total: 2 })).toEqual([
      { name: "p", base: "p", testMatch: ["y.spec.ts"] },
      { name: "p~rest", base: "p", testMatch: ["x.spec.ts"], grepInvert: ZH },
    ]);
    expect(projectsForShard(projects, weights, { current: 2, total: 2 })).toEqual([
      { name: "p~zh", base: "p", testMatch: ["x.spec.ts"], grep: ZH },
      { name: "q", base: "q", testMatch: ["x.spec.ts"] },
    ]);
  });

  it("runs every file of every project once over the shards", () => {
    const names = Array.from({ length: 3 }, (_, index) =>
      projectsForShard(projects, weights, { current: index + 1, total: 3 }).flatMap((project) =>
        project.testMatch.map((file) => `${project.base} ${file}`),
      ),
    ).flat();
    expect(names.toSorted()).toEqual(["p x.spec.ts", "p x.spec.ts", "p y.spec.ts", "q x.spec.ts"]);
  });
});

describe("the weights file", () => {
  const weights: Weights = JSON.parse(
    readFileSync(resolve(import.meta.dirname, "../site-weights.json"), "utf8"),
  );

  it("holds a time for every unit, with the Chinese ones part of it", () => {
    const units = Object.values(weights).flatMap((files) => Object.entries(files));
    expect(units.length).toBeGreaterThan(100);
    for (const [file, weight] of units) {
      expect(file).toMatch(/\.spec\.ts$/);
      expect(weight.seconds).toBeGreaterThanOrEqual(0);
      expect(weight.zh).toBeGreaterThanOrEqual(0);
      expect(weight.zh).toBeLessThanOrEqual(weight.seconds);
    }
  });

  it("balances the sixteen shards within 2% of each other", () => {
    const pairs = Object.entries(weights).flatMap(([project, files]) =>
      Object.keys(files).map((file) => ({ project, file })),
    );
    const loads = loadsOf(planShards(pairs, weights, 16), weights);
    expect(Math.max(...loads) / Math.min(...loads)).toBeLessThan(1.02);
  });
});

const timed = (projectName: string, ...durations: number[]) => ({
  projectName,
  results: durations.map((duration) => ({ duration })),
});

describe("weightsFromReport", () => {
  it("sums the seconds per project and file, and those of the Chinese tests, with retries", () => {
    const report = {
      suites: [
        {
          title: "pages.spec.ts",
          specs: [{ title: "has a title", file: "pages.spec.ts", tests: [timed("b", 1500)] }],
          suites: [
            {
              title: "/zh/docs",
              specs: [
                {
                  title: "has a title",
                  file: "pages.spec.ts",
                  tests: [timed("b", 1000, 500), timed("a", 250)],
                },
              ],
            },
          ],
        },
      ],
    };
    const weights = weightsFromReport(report);
    expect(weights).toEqual({
      a: { "pages.spec.ts": { seconds: 0.3, zh: 0.3 } },
      b: { "pages.spec.ts": { seconds: 3, zh: 1.5 } },
    });
    expect(Object.keys(weights)).toEqual(["a", "b"]);
    expect(formatWeights(weights)).toBe(
      `{\n  "a": {\n    "pages.spec.ts": { "seconds": 0.3, "zh": 0.3 }\n  },\n  "b": {\n    "pages.spec.ts": { "seconds": 3, "zh": 1.5 }\n  }\n}\n`,
    );
    expect(JSON.parse(formatWeights(weights))).toEqual(weights);
  });
});
