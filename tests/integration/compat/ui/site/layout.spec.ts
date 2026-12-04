import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  COPY,
  OUTLINE_MAX,
  PHONE_MAX,
  SAMPLE,
  WIDTHS,
  bar,
  pageAt,
  sideways,
  type SitePage,
} from "./site";

// The layout at the widths where it changes, on a page of each kind in each language: nothing
// reaches past the window, the top bar keeps its controls apart, and each width gets its own
// navigation: the menu on a phone, the sidebar and the links of the top bar beside a page.

const PAGES: readonly SitePage[] = [
  ...SAMPLE,
  // A page with long code lines, a table and a deep outline.
  pageAt("en", "/docs/deployment/docker"),
  pageAt("zh-CN", "/docs/deployment/docker"),
];

const settle = async (page: Page, site: SitePage, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(site.path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
};

for (const width of WIDTHS) {
  test.describe(`at ${width} px`, () => {
    for (const site of PAGES) {
      test(`${site.path} fits the window, h1 included`, async ({ page }) => {
        await settle(page, site, width);
        expect(await sideways(page)).toEqual([]);
        const title = await page.getByRole("heading", { level: 1 }).boundingBox();
        expect(title).not.toBeNull();
        expect(title!.x).toBeGreaterThanOrEqual(0);
        expect(title!.x + title!.width).toBeLessThanOrEqual(width + 0.5);
      });

      test(`${site.path} keeps the controls of the top bar apart, and big enough to hit`, async ({
        page,
      }) => {
        await settle(page, site, width);
        const controls = bar(page, site.locale);
        const shown = [controls.search, controls.language, controls.theme, controls.github];
        if (width <= PHONE_MAX) shown.push(controls.menu);
        const boxes = [];
        for (const control of shown) {
          await expect(control).toBeVisible();
          const box = await control.boundingBox();
          expect(box).not.toBeNull();
          // WCAG 2.2, 2.5.8: a target is at least 24 by 24 CSS px.
          expect(box!.width).toBeGreaterThanOrEqual(24);
          expect(box!.height).toBeGreaterThanOrEqual(24);
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(width + 0.5);
          boxes.push(box!);
        }
        for (const [at, first] of boxes.entries()) {
          for (const second of boxes.slice(at + 1)) {
            const apart =
              first.x + first.width <= second.x + 0.5 ||
              second.x + second.width <= first.x + 0.5 ||
              first.y + first.height <= second.y + 0.5 ||
              second.y + second.height <= first.y + 0.5;
            expect(apart, `${JSON.stringify(first)} meets ${JSON.stringify(second)}`).toBe(true);
          }
        }
      });

      test(`${site.path} has the navigation of its width, and one logo`, async ({ page }) => {
        await settle(page, site, width);
        const copy = COPY[site.locale];
        const controls = bar(page, site.locale);
        const onPhone = width <= PHONE_MAX;
        const links = [copy["nav.docs"], copy["nav.api"], copy["nav.quickstart"]];
        for (const name of links) {
          const link = controls.nav.getByRole("link", { name, exact: true });
          if (onPhone) await expect(link).toBeHidden();
          else await expect(link.first()).toBeVisible();
        }
        if (onPhone) await expect(controls.menu).toBeVisible();
        else await expect(controls.menu).toBeHidden();
        if (site.kind === "docs" || site.kind === "reference" || site.kind === "endpoint") {
          const sidebar = page
            .getByRole("navigation", {
              name: site.kind === "docs" ? copy["nav.documentation"] : copy["nav.apiReference"],
            })
            .first();
          if (onPhone) await expect(sidebar).toBeHidden();
          else await expect(sidebar).toBeVisible();
        }
        if (site.kind === "docs") {
          const outline = page.getByRole("navigation", { name: copy["doc.onThisPage"] });
          if (width > OUTLINE_MAX) await expect(outline).toBeVisible();
          else await expect(outline).toBeHidden();
        }
        // The brand link is the only one: a phone has no second logo in its menu or its page.
        await expect(page.getByRole("link", { name: copy["brand.name"], exact: true })).toHaveCount(
          1,
        );
      });
    }
  });
}

test.describe("the top bar", () => {
  test("keeps its height and its place while the page scrolls", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.goto(pageAt("en", "/docs/deployment/docker").path);
    const nav = bar(page, "en").nav;
    const before = await nav.boundingBox();
    await page.mouse.wheel(0, 2000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
    const after = await nav.boundingBox();
    expect(after?.y).toBeCloseTo(before?.y ?? 0, 0);
    expect(after?.height).toBeCloseTo(before?.height ?? 0, 0);
  });
});

// Text scales with the window, so what a visitor meets first reads well on a 320px phone and on a
// wide screen alike, and a line never ends on a single stray word.
const TYPE_WIDTHS = [320, 360, 390, 430, 600, 768, 1024, 1280, 1920] as const;

/** The font size of the first element matching `selector`, and how its text breaks into lines. */
const typeOf = (page: Page, selector: string) =>
  page.evaluate((query) => {
    const element = document.querySelector(query);
    if (element === null) throw new Error(`no ${query}`);
    const size = Number.parseFloat(getComputedStyle(element).fontSize);
    const range = document.createRange();
    range.selectNodeContents(element);
    const lines = new Map<number, { left: number; right: number }>();
    for (const rect of range.getClientRects()) {
      if (rect.width < 1) continue;
      const top = Math.round(rect.top / 4);
      const line = lines.get(top);
      lines.set(top, {
        left: Math.min(line?.left ?? rect.left, rect.left),
        right: Math.max(line?.right ?? rect.right, rect.right),
      });
    }
    const widths = [...lines.values()].map((line) => line.right - line.left);
    return { size, widths };
  }, selector);

for (const locale of ["en", "zh-CN"] as const) {
  test.describe(`type in ${locale}`, () => {
    const home = pageAt(locale, "/");
    test("the title and the lead grow with the window and never shrink back", async ({ page }) => {
      const titles: number[] = [];
      const leads: number[] = [];
      for (const width of TYPE_WIDTHS) {
        await settle(page, home, width);
        titles.push((await typeOf(page, "h1")).size);
        const lead = await typeOf(page, "h1 ~ div, h1 + div");
        leads.push(lead.size);
      }
      expect(titles, "the title").toEqual(titles.toSorted((a, b) => a - b));
      expect(leads, "the lead").toEqual(leads.toSorted((a, b) => a - b));
      // Not one size for every window, and each size where a reader can use it.
      expect(titles.at(-1)! - titles[0]!).toBeGreaterThan(14);
      expect(titles[0]!).toBeGreaterThanOrEqual(27);
      expect(titles.at(-1)!).toBeLessThanOrEqual(60);
      expect(leads[0]!).toBeGreaterThanOrEqual(16);
    });

    for (const width of TYPE_WIDTHS) {
      test(`the title is set in few, even lines at ${width} px`, async ({ page }) => {
        await settle(page, home, width);
        const { widths, size } = await typeOf(page, "h1");
        expect(widths.length, `lines: ${widths.map(Math.round).join(", ")}`).toBeLessThanOrEqual(
          width < 600 ? 4 : 3,
        );
        // The last line is no stray word: at least a third of the longest line.
        if (widths.length > 1) {
          expect(widths.at(-1)!, `lines: ${widths.map(Math.round).join(", ")}`).toBeGreaterThan(
            Math.max(...widths) / 3,
          );
        }
        // The body of the page never sets text below what a phone can read.
        expect(size).toBeGreaterThanOrEqual(27);
      });
    }

    for (const width of [320, 390]) {
      test(`the text of the page stays readable at ${width} px`, async ({ page }) => {
        await settle(page, home, width);
        const small = await page.evaluate(() =>
          [...document.querySelectorAll("main *")]
            .filter((element) => {
              const own = [...element.childNodes].some(
                (node) =>
                  node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
              );
              return own && Number.parseFloat(getComputedStyle(element).fontSize) < 12;
            })
            .map((element) => (element.textContent ?? "").trim().slice(0, 40)),
        );
        expect(small).toEqual([]);
      });
    }
  });
}
