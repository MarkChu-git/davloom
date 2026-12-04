import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "./fixtures";
import { DIST, PAGES, withoutZh } from "./site";

// Every link of every page leads somewhere: to a page the build wrote, to a heading it holds, or
// to a file it ships. Read from the pages themselves, so a link that stops leading anywhere fails
// whichever page it is on.

const KNOWN = new Set(PAGES.map((page) => page.path));
/** The ids a page holds, from the file the build wrote. */
const idsOf = (path: string): Set<string> => {
  const file = resolve(DIST, path === "/" ? "index.html" : `${path.slice(1)}.html`);
  const html = readFileSync(file, "utf8");
  return new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1] ?? ""));
};
const IDS = new Map(PAGES.map((page) => [page.path, idsOf(page.path)]));

const SHIPPED = [
  "/favicon.svg",
  "/og.png",
  "/robots.txt",
  "/sitemap.xml",
  "/llms.txt",
  "/llms-full.txt",
];

test.describe("a link on a page", () => {
  for (const entry of PAGES) {
    test(`${entry.path} leads somewhere`, async ({ page }) => {
      await page.goto(entry.path);
      const hrefs = await page
        .locator("a[href]")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
      expect(hrefs.length).toBeGreaterThan(5);
      const broken: string[] = [];
      for (const href of hrefs) {
        if (/^(https?:|mailto:)/.test(href)) continue;
        const hash = href.indexOf("#");
        const path = hash === -1 ? href : href.slice(0, hash);
        const fragment = hash === -1 ? undefined : href.slice(hash + 1);
        const target = path === "" ? entry.path : path === "/" ? "/" : path.replace(/\/$/, "");
        if (!KNOWN.has(target) && !SHIPPED.includes(target)) {
          broken.push(`${href}: no such page`);
          continue;
        }
        if (fragment !== undefined && fragment !== "") {
          const id = decodeURIComponent(fragment);
          if (!IDS.get(target)?.has(id)) broken.push(`${href}: no such heading`);
        }
      }
      expect(broken).toEqual([]);
    });
  }
});

test.describe("a link that leaves the site", () => {
  test("is https, and opens in a new tab only with noopener", async ({ page }) => {
    // Every English page in one test: each takes a moment to load, and a busy runner takes longer.
    test.setTimeout(180_000);
    const seen = new Set<string>();
    for (const entry of PAGES.filter((candidate) => candidate.locale === "en")) {
      await page.goto(entry.path);
      const links = await page.locator("a[href^='http']").evaluateAll((elements) =>
        elements.map((element) => ({
          href: element.getAttribute("href") ?? "",
          target: element.getAttribute("target"),
          rel: element.getAttribute("rel") ?? "",
        })),
      );
      for (const link of links) {
        seen.add(link.href);
        expect(link.href, entry.path).toMatch(/^https:\/\//);
        if (link.target === "_blank") expect(link.rel, link.href).toMatch(/noopener/);
      }
    }
    // The Dashboard's and the project's own places are among them.
    expect(
      [...seen].some((href) => href.startsWith("https://github.com/MarkChu-git/davloom")),
    ).toBe(true);
    expect(seen.size).toBeGreaterThan(3);
  });

  test("of the project's own repository points at a branch that exists in the link's form", async ({
    page,
  }) => {
    for (const entry of PAGES.filter(
      (candidate) => candidate.locale === "en" && candidate.kind === "docs",
    )) {
      await page.goto(entry.path);
      const edits = await page
        .locator("a[href*='github.com/MarkChu-git/davloom/edit/']")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
      for (const href of edits) expect(href).toMatch(/\/edit\/main\/.+\.md$/);
    }
  });
});

test.describe("each language", () => {
  test("has the same pages as the other, at the address with and without /zh", () => {
    const english = PAGES.filter((page) => page.locale === "en").map((page) => page.path);
    const chinese = PAGES.filter((page) => page.locale === "zh-CN").map((page) =>
      withoutZh(page.path),
    );
    expect(chinese.toSorted()).toEqual(english.toSorted());
  });

  for (const entry of PAGES) {
    test(`${entry.path} links to its page in the other language, and itself`, async ({ page }) => {
      await page.goto(entry.path);
      const alternates = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((links) =>
          Object.fromEntries(
            links.map((link) => [
              link.getAttribute("hreflang"),
              new URL(link.getAttribute("href") ?? "").pathname,
            ]),
          ),
        );
      const other =
        entry.locale === "en"
          ? entry.path === "/"
            ? "/zh"
            : `/zh${entry.path}`
          : withoutZh(entry.path);
      expect(alternates[entry.locale === "en" ? "zh-CN" : "en"]).toBe(other);
      expect(alternates[entry.locale]).toBe(entry.path);
      expect(alternates["x-default"]).toBe(withoutZh(entry.path));
      expect(KNOWN.has(other), `${entry.path} -> ${other}`).toBe(true);
    });
  }
});
