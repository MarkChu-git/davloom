// Proves the split of the site job: Playwright lists the tests of every shard, and together they
// are exactly the tests that an unsharded run lists, each once. It needs the website's build
// (`bun run --filter @davloom/site build`), because the specs read the pages it wrote.
//
//   bun run --filter @davloom/compat-tests test:site:shards
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { planShards, shardSeconds, type Weights } from "./plan";

const COMPAT = resolve(import.meta.dirname, "..");
const SHARDS = 16;

interface ListedSuite {
  readonly title: string;
  readonly suites?: readonly ListedSuite[];
  readonly specs?: readonly {
    readonly title: string;
    readonly file: string;
    readonly tests: readonly { readonly projectName: string }[];
  }[];
}

/** The tests `playwright test --list` prints, as project, file and titles, with how often each is. */
const list = async (shard: string | undefined): Promise<Map<string, number>> => {
  const env = { ...process.env, SITE_SHARD: shard ?? "" };
  const run = Bun.spawn(
    [
      "bunx",
      "--bun",
      "playwright",
      "test",
      "-c",
      "playwright.site.config.ts",
      "--list",
      "--reporter=json",
    ],
    { cwd: COMPAT, env, stdout: "pipe", stderr: "pipe" },
  );
  const [out, err] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
  ]);
  if ((await run.exited) !== 0) throw new Error(`Listing ${shard ?? "all"} failed:\n${err}${out}`);
  const found = new Map<string, number>();
  const visit = (suite: ListedSuite, titles: readonly string[]): void => {
    const here = [...titles, suite.title];
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        // A split file runs in `<project>~zh` and `<project>~rest`: both are the project.
        const project = test.projectName.replace(/~(?:zh|rest)$/, "");
        const key = [project, spec.file, ...here, spec.title].join(" › ");
        found.set(key, (found.get(key) ?? 0) + 1);
      }
    }
    for (const child of suite.suites ?? []) visit(child, here);
  };
  const listed: { suites: ListedSuite[] } = JSON.parse(out);
  for (const suite of listed.suites) visit(suite, []);
  return found;
};

const sum = (counts: Iterable<number>): number => [...counts].reduce((a, b) => a + b, 0);

const unsharded = await list(undefined);
const shards = await Promise.all(
  Array.from({ length: SHARDS }, (_, index) => list(`${index + 1}/${SHARDS}`)),
);

const together = new Map<string, number>();
for (const shard of shards) {
  for (const [key, count] of shard) together.set(key, (together.get(key) ?? 0) + count);
}
const problems: string[] = [];
for (const [key, count] of unsharded) {
  if (together.get(key) !== count)
    problems.push(`${key}: ${count} unsharded, ${together.get(key) ?? 0} in the shards`);
}
for (const [key, count] of together) {
  if (!unsharded.has(key)) problems.push(`${key}: ${count} in the shards, none unsharded`);
}
if (sum(together.values()) !== sum(unsharded.values())) {
  problems.push(
    `${sum(together.values())} tests in the shards, ${sum(unsharded.values())} unsharded`,
  );
}
shards.forEach((shard, index) => {
  if (shard.size === 0) problems.push(`shard ${index + 1} runs no test`);
});
if (problems.length > 0) {
  console.error(
    `The ${SHARDS} shards are not the unsharded run:\n${problems.slice(0, 20).join("\n")}`,
  );
  process.exit(1);
}

const weights: Weights = JSON.parse(readFileSync(resolve(COMPAT, "site-weights.json"), "utf8"));
const pairs = [
  ...new Set([...unsharded.keys()].map((key) => key.split(" › ").slice(0, 2).join(" › "))),
].map((pair) => {
  const [project = "", file = ""] = pair.split(" › ");
  return { project, file };
});
const seconds = shardSeconds(planShards(pairs, weights, SHARDS), weights);
console.log(
  `${sum(unsharded.values())} tests, each in exactly one of ${SHARDS} shards (${shards
    .map((shard) => sum(shard.values()))
    .join(
      ", ",
    )}); planned seconds of test time per shard ${Math.min(...seconds).toFixed(0)} to ${Math.max(...seconds).toFixed(0)}`,
);
