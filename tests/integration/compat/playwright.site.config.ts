import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { parseShard, projectsForShard, type Weights } from "./shards/plan";
import { SITE_ORIGIN, SITE_PORT } from "./ui/instances";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

// Lets a machine reuse a browser it already has instead of `playwright install chromium`.
const executablePath = process.env.DAVLOOM_CHROMIUM_PATH;

/** Specs about what a browser alone decides, so they run in every engine and at every size. */
const EVERYWHERE = [
  "pages.spec.ts",
  "layout.spec.ts",
  "theme.spec.ts",
  "language.spec.ts",
  "search.spec.ts",
  "search-matching.spec.ts",
  "print.spec.ts",
  "request-languages.spec.ts",
  "docs.spec.ts",
  "reference.spec.ts",
  "menu.spec.ts",
  "page-actions.spec.ts",
  "operation-actions.spec.ts",
  "blocks.spec.ts",
  "code-blocks.spec.ts",
  "diagrams-math.spec.ts",
  "mermaid.spec.ts",
  "page-chrome.spec.ts",
  "resilience.spec.ts",
  "landing.spec.ts",
  "a11y.spec.ts",
  "mdx.spec.ts",
  "graph.spec.ts",
  "sidebar-tree.spec.ts",
  "content-on-demand.spec.ts",
];

/**
 * The layout spec sets the window's width itself, at every width where the layout changes, so it
 * runs in the desktop projects: a phone's emulation holds the width it started with.
 */
const SETS_ITS_OWN_SIZE = ["layout.spec.ts"];
const AT_THE_SIZE_OF_THE_DEVICE = EVERYWHERE.filter((spec) => !SETS_ITS_OWN_SIZE.includes(spec));

/** Specs of the files the build wrote and of the HTTP answers: one engine and one size say it all. */
const ONCE = ["links.spec.ts", "seo.spec.ts", "nojs.spec.ts", "perf.spec.ts", "mathml.spec.ts"];

const chromium = {
  ...devices["Desktop Chrome"],
  launchOptions: executablePath ? { executablePath } : {},
};

/** Every project of the website's specs, each with the files it runs. */
const SITE_PROJECTS = [
  { name: "site-desktop", testMatch: [...EVERYWHERE, ...ONCE], use: { ...chromium } },
  {
    name: "site-desktop-dark",
    testMatch: ["theme.spec.ts", "landing.spec.ts", "a11y.spec.ts", "layout.spec.ts"],
    use: { ...chromium, colorScheme: "dark" as const },
  },
  {
    name: "site-tablet",
    testMatch: AT_THE_SIZE_OF_THE_DEVICE,
    use: { ...chromium, viewport: { width: 820, height: 1180 } },
  },
  {
    name: "site-phone",
    testMatch: AT_THE_SIZE_OF_THE_DEVICE,
    use: { ...devices["Pixel 7"], launchOptions: chromium.launchOptions },
  },
  {
    name: "site-phone-320-dark",
    testMatch: AT_THE_SIZE_OF_THE_DEVICE,
    use: {
      ...chromium,
      viewport: { width: 320, height: 640 },
      isMobile: true,
      hasTouch: true,
      colorScheme: "dark" as const,
    },
  },
  { name: "site-firefox", testMatch: EVERYWHERE, use: { ...devices["Desktop Firefox"] } },
  { name: "site-webkit", testMatch: EVERYWHERE, use: { ...devices["Desktop Safari"] } },
  {
    name: "site-webkit-phone",
    testMatch: AT_THE_SIZE_OF_THE_DEVICE,
    use: { ...devices["iPhone 13"] },
  },
];

/**
 * `SITE_SHARD=3/16` runs the third of sixteen shards: the files that shards/plan.ts gives it by the
 * seconds they took (site-weights.json), a file of Chinese and other pages in two projects when one
 * file alone is too long for a shard. Without it every project runs every file, as on a laptop.
 */
const shard = parseShard(process.env.SITE_SHARD);
const weights: Weights = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "site-weights.json"), "utf8"),
);
const useOf = new Map(SITE_PROJECTS.map(({ name, use }) => [name, use]));
const projects = shard
  ? projectsForShard(SITE_PROJECTS, weights, shard).map(({ base, ...project }) => ({
      ...project,
      use: useOf.get(base),
    }))
  : SITE_PROJECTS;

/**
 * The website's production build, in local workerd with the asset rules of apps/site/wrangler.jsonc
 * (`scripts/serve-site.ts`), in a browser. Run `bun run --filter @davloom/site build` first.
 *
 * Chromium takes every spec at a desktop, a tablet and two phone sizes, in light and dark mode;
 * Firefox and WebKit take the browser-decided ones at a desktop and a phone size.
 */
export default defineConfig({
  testDir: "./ui/site",
  forbidOnly: true,
  fullyParallel: true,
  reporter: "list",
  use: { ...chromium, baseURL: SITE_ORIGIN, timezoneId: "UTC", locale: "en-US" },
  projects,
  webServer: {
    command: `bun tests/integration/compat/scripts/serve-site.ts ${SITE_PORT}`,
    cwd: REPO_ROOT,
    url: `${SITE_ORIGIN}/robots.txt`,
    timeout: 60_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
  },
});
