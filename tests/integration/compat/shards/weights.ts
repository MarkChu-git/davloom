// Rewrites site-weights.json from the JSON report of a run of the site specs, which is what
// planShards balances the shards by. Run the specs, then this script, and commit the file:
//
//   cd tests/integration/compat
//   PLAYWRIGHT_JSON_OUTPUT_NAME=report.json bunx --bun playwright test -c playwright.site.config.ts --reporter=json
//   bun shards/weights.ts report.json
//
// Run it without SITE_SHARD, on the machine whose speed the shards should follow (a CI runner).
import { ZH, type Weights } from "./plan";

interface ReportSuite {
  readonly title: string;
  readonly suites?: readonly ReportSuite[];
  readonly specs?: readonly {
    readonly title: string;
    readonly file: string;
    readonly tests: readonly {
      readonly projectName: string;
      readonly results: readonly { readonly duration: number }[];
    }[];
  }[];
}

export interface Report {
  readonly suites: readonly ReportSuite[];
}

const round = (seconds: number): number => Math.round(seconds * 10) / 10;

/** Sums the seconds of every test per project and spec file, and those of the Chinese ones. */
export const weightsFromReport = (report: Report): Weights => {
  const sums = new Map<string, Map<string, { seconds: number; zh: number }>>();
  const visit = (suite: ReportSuite, titles: readonly string[]): void => {
    const here = [...titles, suite.title];
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        // Playwright matches grep against this, so the Chinese tests are the ones it will select.
        const grepTitle = [test.projectName, ...here, spec.title].join(" ");
        const seconds = test.results.reduce((sum, result) => sum + result.duration, 0) / 1000;
        const files = sums.get(test.projectName) ?? new Map();
        const sum = files.get(spec.file) ?? { seconds: 0, zh: 0 };
        sum.seconds += seconds;
        if (ZH.test(grepTitle)) sum.zh += seconds;
        files.set(spec.file, sum);
        sums.set(test.projectName, files);
      }
    }
    for (const child of suite.suites ?? []) visit(child, here);
  };
  for (const suite of report.suites) visit(suite, []);
  return Object.fromEntries(
    [...sums]
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([project, files]) => [
        project,
        Object.fromEntries(
          [...files]
            .toSorted(([a], [b]) => (a < b ? -1 : 1))
            .map(([file, { seconds, zh }]) => [file, { seconds: round(seconds), zh: round(zh) }]),
        ),
      ]),
  );
};

/** One line per spec file, so a refresh changes only the lines whose time changed. */
export const formatWeights = (weights: Weights): string =>
  `{\n${Object.entries(weights)
    .map(
      ([project, files]) =>
        `  ${JSON.stringify(project)}: {\n${Object.entries(files)
          .map(
            ([file, { seconds, zh }]) =>
              `    ${JSON.stringify(file)}: { "seconds": ${seconds}, "zh": ${zh} }`,
          )
          .join(",\n")}\n  }`,
    )
    .join(",\n")}\n}\n`;

if (import.meta.main) {
  const path = process.argv[2];
  if (path === undefined) {
    console.error("usage: bun shards/weights.ts <Playwright JSON report>");
    process.exit(1);
  }
  const weights = weightsFromReport(await Bun.file(path).json());
  await Bun.write(new URL("../site-weights.json", import.meta.url), formatWeights(weights));
}
