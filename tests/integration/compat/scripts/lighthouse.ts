// Runs Lighthouse on every Dashboard page and every kind of page of the website, from their
// production builds, in local workerd, with the desktop and the mobile preset, and fails when the
// median score of any category is below THRESHOLD. `bun run lighthouse` from the repository root;
// CI's `lighthouse` job runs the same.
//
//   bun run lighthouse                 builds the Dashboard and the website first
//   bun run lighthouse --target=site   measures the website only (or `--target=dashboard`)
//   bun run lighthouse --no-build      measures the builds in apps/web/dist and apps/site/dist
//   bun run lighthouse --only=sign-in  measures the pages whose name or path contains the text
//
// It writes the HTML report of each page's median run and summary.json to reports/lighthouse/.
// Chromium is DAVLOOM_CHROMIUM_PATH, or else the one `playwright install chromium` downloaded.
//
// Both presets simulate their throttling: the page loads at the machine's full speed, and the
// timings are worked out afterwards for a CPU slowed by the preset's factor. A fixed factor made a
// slow CI runner score the same build several points lower than a fast one, so each run gathers
// first, and is then audited with the factor lowered on a machine slower than the reference, by the
// benchmark index that run measured (cpu-calibration.ts), so it emulates the same device.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { launch } from "chrome-launcher";
import lighthouse, { type Config, type Flags, type Result } from "lighthouse";
import desktopConfig from "lighthouse/core/config/desktop-config.js";
import { computeMedianRun } from "lighthouse/core/lib/median-run.js";
import { ReportGenerator } from "lighthouse/report/generator/report-generator.js";
import { ADMIN, signInOwner, startWorkersServer } from "../http/davloom";
import { startSiteServer } from "../http/site";
import { calibrate, median, REFERENCE_BENCHMARK_INDEX, type Calibration } from "./cpu-calibration";

/** The lowest median score, out of 100, that any category of any page may have. */
const THRESHOLD = 96;
/** Runs per page and preset; the median of each category's scores counts. */
const DEFAULT_RUNS = 3;
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"] as const;
type Category = (typeof CATEGORIES)[number];

/**
 * What the instance holds when a page is measured. The pages run in this order: `new` before the
 * owner has an account, `signed-out` after, and `signed-in` with the owner's session.
 */
type State = "new" | "signed-out" | "signed-in" | "static";
const STATES: readonly State[] = ["static", "new", "signed-out", "signed-in"];

/** What a page belongs to: the Dashboard (a Worker with a database) or the website (static files). */
type Target = "dashboard" | "site";

/**
 * Every Dashboard page, and one of each kind of page of the website: the landing page, the
 * documentation's index, a page with code blocks, the API reference's index and one endpoint. Add
 * a page here; `path` must be where the page stays once it has loaded.
 */
const PAGES: readonly { name: string; path: string; state: State; target: Target }[] = [
  { name: "site-home", path: "/", state: "static", target: "site" },
  { name: "site-docs", path: "/docs", state: "static", target: "site" },
  { name: "site-quickstart", path: "/docs/quickstart", state: "static", target: "site" },
  { name: "site-reference", path: "/reference", state: "static", target: "site" },
  { name: "site-endpoint", path: "/reference/post-mounts", state: "static", target: "site" },
  { name: "register", path: "/register", state: "new", target: "dashboard" },
  { name: "sign-in", path: "/sign-in", state: "signed-out", target: "dashboard" },
  { name: "overview", path: "/", state: "signed-in", target: "dashboard" },
  { name: "files", path: "/files", state: "signed-in", target: "dashboard" },
  { name: "credentials", path: "/credentials", state: "signed-in", target: "dashboard" },
  { name: "storage", path: "/storage", state: "signed-in", target: "dashboard" },
  { name: "settings", path: "/settings", state: "signed-in", target: "dashboard" },
];

const PRESETS: readonly { name: string; config: Config | undefined }[] = [
  { name: "desktop", config: desktopConfig },
  // Lighthouse's default: a phone on a slow 4G connection with a 4x slower CPU.
  { name: "mobile", config: undefined },
];

const REPO_ROOT = resolve(import.meta.dirname, "../../../..");
const REPORT_DIRECTORY = resolve(REPO_ROOT, "reports/lighthouse");

const args = process.argv.slice(2);
const option = (name: string) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const only = option("only");
const RUNS = Number(option("runs") ?? DEFAULT_RUNS);
if (!Number.isInteger(RUNS) || RUNS < 1) {
  console.error(`--runs takes a whole number of at least 1, not ${option("runs")}`);
  process.exit(1);
}
const presets = PRESETS.filter(({ name }) => [undefined, name].includes(option("preset")));
const targetOption = option("target");
if (targetOption !== undefined && targetOption !== "dashboard" && targetOption !== "site") {
  console.error(`--target takes dashboard or site, not ${targetOption}`);
  process.exit(1);
}
const pages = PAGES.filter(
  ({ name, path, target }) =>
    (targetOption === undefined || target === targetOption) &&
    (only === undefined || name.includes(only) || path.includes(only)),
);
if (pages.length === 0) {
  console.error(`No page matches --only=${only}`);
  process.exit(1);
}

const needs = (target: Target) => pages.some((page) => page.target === target);

if (!args.includes("--no-build")) {
  for (const [target, workspace] of [
    ["dashboard", "@davloom/web"],
    ["site", "@davloom/site"],
  ] as const) {
    if (!needs(target)) continue;
    const build = spawnSync("bun", ["run", "--filter", workspace, "build"], {
      cwd: REPO_ROOT,
      stdio: "inherit",
    });
    if (build.status !== 0) process.exit(build.status ?? 1);
  }
}

interface Measurement {
  readonly page: string;
  readonly path: string;
  readonly preset: string;
  readonly scores: Record<Category, number>;
  readonly metrics: Record<string, number | undefined>;
  readonly failures: readonly string[];
  /** Each run's benchmark index and the CPU slowdown it was audited with. */
  readonly calibrations: readonly Calibration[];
}

/**
 * Gathers one run of `url`, then audits it with the preset's CPU slowdown calibrated to the
 * benchmark index Lighthouse measured during the run. The slowdown only enters the audit, which simulates it,
 * so the gathered run is the same whatever it is; Lighthouse keeps the settings it gathered with,
 * so the calibrated factor is written into them before the audit.
 */
const calibratedRun = async (
  url: string,
  flags: Flags,
  config: Config | undefined,
): Promise<{ lhr: Result; calibration: Calibration }> => {
  const directory = mkdtempSync(resolve(tmpdir(), "davloom-lighthouse-"));
  try {
    await lighthouse(url, { ...flags, gatherMode: directory }, config);
    const path = resolve(directory, "artifacts.json");
    const artifacts = JSON.parse(readFileSync(path, "utf8"));
    if (artifacts.settings?.throttlingMethod !== "simulate") {
      throw new Error(
        `Lighthouse throttled ${url} by ${artifacts.settings?.throttlingMethod}, so its CPU slowdown cannot be calibrated after the run`,
      );
    }
    const calibration = calibrate(
      artifacts.settings.throttling.cpuSlowdownMultiplier,
      artifacts.BenchmarkIndex,
    );
    artifacts.settings.throttling.cpuSlowdownMultiplier = calibration.cpuSlowdownMultiplier;
    writeFileSync(path, JSON.stringify(artifacts));
    const throttling = { cpuSlowdownMultiplier: calibration.cpuSlowdownMultiplier };
    const result = await lighthouse(url, { ...flags, throttling, auditMode: directory }, config);
    if (result === undefined) throw new Error(`Lighthouse returned nothing for ${url}`);
    const applied = result.lhr.configSettings.throttling.cpuSlowdownMultiplier;
    if (applied !== calibration.cpuSlowdownMultiplier) {
      throw new Error(
        `Lighthouse audited ${url} with a ${applied}x CPU slowdown, not the calibrated ${calibration.cpuSlowdownMultiplier}x`,
      );
    }
    return { lhr: result.lhr, calibration };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

const METRICS = [
  "first-contentful-paint",
  "largest-contentful-paint",
  "total-blocking-time",
  "cumulative-layout-shift",
  "speed-index",
] as const;

const chromePath = process.env.DAVLOOM_CHROMIUM_PATH || chromium.executablePath();
const server = needs("dashboard") ? await startWorkersServer() : undefined;
const site = needs("site") ? await startSiteServer() : undefined;
const originOf = (target: Target): string => {
  const origin = (target === "site" ? site : server)?.url;
  if (origin === undefined) throw new Error(`The ${target} server is not running`);
  return origin;
};
// The browser's language, such as zh-CN, which the Dashboard shows its pages in.
const lang = option("lang");
const chrome = await launch({
  chromePath,
  chromeFlags: [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    ...(lang === undefined ? [] : [`--lang=${lang}`, `--accept-lang=${lang}`]),
  ],
});

rmSync(REPORT_DIRECTORY, { recursive: true, force: true });
mkdirSync(REPORT_DIRECTORY, { recursive: true });

const measurements: Measurement[] = [];

let hasOwner = false;

/** Moves the instance on to `state`, and returns the headers its pages are measured with. */
const reach = async (state: State): Promise<Record<string, string>> => {
  if (state === "new" || state === "static") return {};
  // `--only` can skip the pages before this one, so the owner is created where it is first needed.
  if (server === undefined) throw new Error("The Dashboard server is not running");
  if (!hasOwner) {
    const registered = await server.fetch("/api/registration", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ADMIN),
    });
    if (registered.status !== 201) {
      throw new Error(`registration failed: ${registered.status} ${await registered.text()}`);
    }
    hasOwner = true;
  }
  return state === "signed-out" ? {} : { cookie: await signInOwner(server) };
};

const measure = async (
  page: (typeof PAGES)[number],
  preset: (typeof PRESETS)[number],
  extraHeaders: Record<string, string>,
): Promise<Measurement> => {
  const url = `${originOf(page.target)}${page.path}`;
  const runs: Result[] = [];
  const calibrations: Calibration[] = [];
  for (let run = 0; run < RUNS; run++) {
    const flags: Flags = { port: chrome.port, output: "html", logLevel: "error", extraHeaders };
    const { lhr, calibration } = await calibratedRun(url, flags, preset.config);
    calibrations.push(calibration);
    if (lhr.runtimeError !== undefined) {
      throw new Error(`Lighthouse could not measure ${url}: ${lhr.runtimeError.message}`);
    }
    // The page that was measured has to be the page asked for, not one it sent the browser on to.
    const landed = new URL(lhr.finalDisplayedUrl).pathname;
    if (landed !== page.path) {
      throw new Error(`${url} ended on ${landed}, so ${page.name} cannot be measured`);
    }
    runs.push(lhr);
  }
  // A category Lighthouse could not score counts as 0.
  const score = (category: Category) =>
    Math.round(median(runs.map((lhr) => (lhr.categories[category]?.score ?? 0) * 100)));
  const scores = {
    performance: score("performance"),
    accessibility: score("accessibility"),
    "best-practices": score("best-practices"),
    seo: score("seo"),
  };
  // The run Lighthouse itself takes as the median, by its first paint and time to interactive:
  // its report and timings are the ones written out, while each score is the median of its own.
  const medianRun: Result = computeMedianRun(runs);
  const metrics = Object.fromEntries(METRICS.map((id) => [id, medianRun.audits[id]?.numericValue]));
  // The report of the median run, rendered again so that it is the one Lighthouse would show.
  writeFileSync(
    resolve(REPORT_DIRECTORY, `${page.name}-${preset.name}.html`),
    ReportGenerator.generateReportHtml(medianRun),
  );
  const failures = CATEGORIES.filter((category) => scores[category] < THRESHOLD).map((category) => {
    const failed = Object.values(medianRun.audits)
      .filter(
        (audit) =>
          audit.score !== null && audit.score < 0.9 && audit.scoreDisplayMode !== "informative",
      )
      .filter((audit) =>
        medianRun.categories[category]?.auditRefs.some(
          (ref) => ref.id === audit.id && ref.weight > 0,
        ),
      )
      .map((audit) => `${audit.id} ${audit.displayValue ?? audit.score}`);
    return `${category} ${scores[category]} < ${THRESHOLD}${failed.length ? ` (${failed.join(", ")})` : ""}`;
  });
  return {
    page: page.name,
    path: page.path,
    preset: preset.name,
    scores,
    metrics,
    failures,
    calibrations,
  };
};

try {
  for (const state of STATES) {
    const statePages = pages.filter((page) => page.state === state);
    if (statePages.length === 0) continue;
    const headers = await reach(state);
    for (const page of statePages) {
      for (const preset of presets) {
        const result = await measure(page, preset, headers);
        measurements.push(result);
        const scores = CATEGORIES.map((c) => `${c} ${result.scores[c]}`).join(", ");
        const machine = result.calibrations
          .map(
            ({ benchmarkIndex, cpuSlowdownMultiplier, clamped }) =>
              `${benchmarkIndex}: ${cpuSlowdownMultiplier}x${clamped ? " (at its bound: far from the reference machine)" : ""}`,
          )
          .join(", ");
        const timing = `FCP ${Math.round(result.metrics["first-contentful-paint"] ?? 0)} ms, LCP ${Math.round(result.metrics["largest-contentful-paint"] ?? 0)} ms, TBT ${Math.round(result.metrics["total-blocking-time"] ?? 0)} ms`;
        console.log(
          `${page.name} ${preset.name}: ${scores} (${timing}; benchmark index and CPU slowdown of each run ${machine})`,
        );
      }
    }
  }
} finally {
  chrome.kill();
  await server?.stop();
  await site?.stop();
}

writeFileSync(
  resolve(REPORT_DIRECTORY, "summary.json"),
  `${JSON.stringify(
    {
      threshold: THRESHOLD,
      runs: RUNS,
      referenceBenchmarkIndex: REFERENCE_BENCHMARK_INDEX,
      measurements,
    },
    null,
    2,
  )}\n`,
);
const belowThreshold = measurements.flatMap(({ page, preset, failures }) =>
  failures.map((failure) => `${page} ${preset}: ${failure}`),
);
if (belowThreshold.length > 0) {
  console.error(`\nLighthouse found ${belowThreshold.length} scores below ${THRESHOLD}:`);
  for (const failure of belowThreshold) console.error(`  ${failure}`);
  process.exit(1);
}
console.log(`\nEvery category of every page scored at least ${THRESHOLD}.`);
