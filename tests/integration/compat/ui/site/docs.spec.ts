import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { inMain, readHtml, readPage } from "./html";
import {
  COPY,
  DIST,
  GITHUB,
  GRAPH_BASE,
  LOCALES,
  PAGES,
  bar,
  follow,
  openSidebar,
  prefix,
  sidebarOf,
  withoutZh,
  type Locale,
} from "./site";

// A page of the documentation: the sidebar, the way from page to page, the outline of the page,
// its code, and the links that leave the site.

const DOCS = PAGES.filter((page) => page.kind === "docs");
const outline = (page: Page, locale: Locale) =>
  page.getByRole("navigation", { name: COPY[locale]["doc.onThisPage"] });

/**
 * Whether a sidebar link is a page: not the map of the links between pages, listed last, and not a
 * link to another site, such as the source code.
 */
const isPage = (href: string) => href.startsWith("/") && withoutZh(href) !== GRAPH_BASE;

/** The pages in the order of the sidebar: what the pager must walk through. */
const order = async (page: Page, locale: Locale) => {
  await page.goto(`${prefix(locale)}/docs`);
  const hrefs = await sidebarOf(page, locale)
    .locator("a[href]")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  return hrefs.filter(isPage);
};

test.describe("the sidebar", () => {
  for (const locale of LOCALES) {
    const pages = DOCS.filter((candidate) => candidate.locale === locale);

    test(`lists every page in ${locale}, once`, async ({ page }) => {
      const hrefs = await order(page, locale);
      expect(hrefs.length).toBe(pages.length);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      expect(hrefs.toSorted()).toEqual(pages.map((entry) => entry.path).toSorted());
    });

    // One test for each page, so a page that is missing or marked wrong is named by its test.
    for (const entry of pages) {
      test(`marks ${entry.path} in ${locale} as the one that is open`, async ({ page }) => {
        await page.goto(entry.path);
        const current = sidebarOf(page, locale).locator('[aria-current="page"]');
        await expect(current, entry.path).toHaveCount(1);
        await expect(current).toHaveAttribute("href", entry.path);
      });
    }
  }

  test("takes the visitor to a page by a click", async ({ page }) => {
    await page.goto("/docs");
    await (
      await openSidebar(page, "en")
    )
      .getByRole("link", { name: "Docker", exact: true })
      .click();
    await expect(page).toHaveURL("/docs/deployment/docker");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Self-host with Docker");
    // A client-side move: the page was not asked for again.
    await expect(page.locator("html")).toHaveAttribute("data-hydrated", "true");
  });

  test("keeps its place in the sidebar for the next page", async ({ page }) => {
    await page.goto("/docs/deployment/docker");
    await (await openSidebar(page, "en")).getByRole("link", { name: "Security" }).click();
    await expect(page).toHaveURL("/docs/security");
    await expect(sidebarOf(page, "en").locator('[aria-current="page"]')).toHaveText("Security");
  });
});

test.describe("the pager", () => {
  // The walk through the whole documentation, one step for each page: from the page, forward to
  // the page the sidebar lists after it, and back. Together the steps are the walk, each in a
  // budget of its own, and the first page has no way back and the last no way on.
  for (const entry of DOCS) {
    const locale = entry.locale;
    test(`walks forward from ${entry.path} in ${locale} to the next page and back`, async ({
      page,
      request,
    }) => {
      // The sidebar's order is in the HTML of the first page: no browser is needed to read it.
      const hrefs = await readPage(request, `${prefix(locale)}/docs`, (document) =>
        [
          ...(document
            .querySelector(`nav[aria-label="${COPY[locale]["nav.documentation"]}"]`)
            ?.querySelectorAll("a[href]") ?? []),
        ]
          .map((link) => link.getAttribute("href") ?? "")
          .filter(isPage),
      );
      const at = hrefs.indexOf(entry.path);
      expect(at, `${entry.path} is in the sidebar`).toBeGreaterThanOrEqual(0);
      const previous = page.getByRole("link", {
        name: new RegExp(`^${COPY[locale]["pager.previous"]}`),
      });
      const next = page.getByRole("link", { name: new RegExp(`^${COPY[locale]["pager.next"]}`) });
      await page.goto(entry.path);
      if (at === 0) await expect(previous).toHaveCount(0);
      const following = hrefs[at + 1];
      if (following === undefined) {
        await expect(next).toHaveCount(0);
        return;
      }
      // The page that was left still has its card for a moment, and a page that has just
      // arrived scrolls to its top: a click waits until the card is the one that leads to the
      // page, and one that missed is made again, unless it already led there.
      const goes = async (link: typeof next, href: string) => {
        await expect(link).toHaveAttribute("href", href);
        await expect(async () => {
          if (new URL(page.url()).pathname === href) return;
          await follow(link);
          await expect(page).toHaveURL(href, { timeout: 1500 });
        }).toPass();
      };
      await goes(next, following);
      await goes(previous, entry.path);
    });
  }

  test("names the page it leads to, in the language of the page", async ({ page }) => {
    await page.goto("/zh/docs/deployment/docker");
    const next = page.getByRole("link", { name: /^下一页：/ });
    await expect(next).toHaveAttribute("href", /^\/zh\/docs\//);
    await expect(next).toHaveAttribute("aria-label", "下一页：迁移到另一个环境");
  });
});

test.describe("the outline", () => {
  const HEADINGS: Record<Locale, string[]> = {
    en: ["With RustFS", "Behind a reverse proxy", "Settings", "Without Docker", "Smoke test"],
    "zh-CN": ["搭配 RustFS", "放在反向代理之后", "设置", "不使用 Docker", "冒烟测试"],
  };

  test.use({ viewport: { width: 1440, height: 900 } });

  for (const locale of LOCALES) {
    test(`lists the headings of the page in ${locale}, in order`, async ({ page }) => {
      await page.goto(`${prefix(locale)}/docs/deployment/docker`);
      await expect(outline(page, locale).getByRole("link")).toHaveText(HEADINGS[locale]);
    });

    test(`goes to a heading and leaves it clear of the top bar in ${locale}`, async ({ page }) => {
      await page.goto(`${prefix(locale)}/docs/deployment/docker`);
      for (const text of HEADINGS[locale]) {
        await outline(page, locale).getByRole("link", { name: text, exact: true }).click();
        const id = decodeURIComponent(new URL(page.url()).hash.slice(1));
        expect(id, text).not.toBe("");
        const heading = page.locator(`[id="${id}"]`);
        await expect(heading).toHaveText(text);
        await expect(heading).toBeInViewport();
        const top = await heading.evaluate((element) => element.getBoundingClientRect().top);
        const bottom = await bar(page, locale).nav.evaluate(
          (element) => element.getBoundingClientRect().bottom,
        );
        expect(top, text).toBeGreaterThanOrEqual(bottom - 1);
      }
    });
  }

  test("marks the section a link goes to, and the last one at the end of the page", async ({
    page,
  }) => {
    await page.goto("/docs/deployment/docker");
    const links = outline(page, "en").getByRole("link");
    await expect(outline(page, "en").locator('a[aria-current="true"]')).toHaveCount(1);
    for (const text of ["Behind a reverse proxy", "Settings", "With RustFS"]) {
      await links.filter({ hasText: text }).click();
      await expect(links.filter({ hasText: text })).toHaveAttribute("aria-current", "true");
      await expect(outline(page, "en").locator('a[aria-current="true"]')).toHaveCount(1);
    }
    // The last headings cannot reach the top of the window: the last one is marked at the end.
    await page.keyboard.press("End");
    await expect(links.filter({ hasText: "Smoke test" })).toHaveAttribute("aria-current", "true");
    await expect(outline(page, "en").locator('a[aria-current="true"]')).toHaveCount(1);
  });

  test("scrolls to the heading of an address that carries one", async ({ page }) => {
    await page.goto("/docs/deployment/docker#smoke-test");
    await expect(page.locator("#smoke-test")).toBeInViewport();
    const top = await page.locator("#smoke-test").evaluate((e) => e.getBoundingClientRect().top);
    const bottom = await bar(page, "en").nav.evaluate((e) => e.getBoundingClientRect().bottom);
    expect(top).toBeGreaterThanOrEqual(bottom - 1);
  });

  test("leaves a page that has no headings below its title without an outline of them", async ({
    page,
  }) => {
    await page.goto("/docs");
    // Whatever the page has, no outline link points at a missing heading.
    for (const href of await outline(page, "en")
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""))) {
      expect(await page.locator(`[id="${decodeURIComponent(href.slice(1))}"]`).count(), href).toBe(
        1,
      );
    }
  });

  test("is not shown where the page has no room for it", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.goto("/docs/deployment/docker");
    await expect(outline(page, "en")).toBeHidden();
  });
});

test.describe("code", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read in Chromium");

  test("is copied by its button, exactly", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/docs/deployment/docker");
    const blocks = page.locator("pre");
    const count = await blocks.count();
    expect(count).toBeGreaterThanOrEqual(5);
    // A block has one button, in the bar above its code or beside it, and it says "Copied to clipboard" a moment
    // after a click: the nth button is the nth block's, whatever it says.
    const buttons = page.getByRole("button", { name: /^(Copy code|Copied to clipboard)$/ });
    await expect(buttons).toHaveCount(count);
    for (let index = 0; index < count; index += 1) {
      const block = blocks.nth(index);
      const shown = ((await block.locator("code").first().textContent()) ?? "").replace(/\n$/, "");
      await block.scrollIntoViewIfNeeded();
      await buttons.nth(index).click();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      // The block's text node keeps its lines apart with elements, so it is the words that match;
      // the copy itself must hold the lines.
      expect(copied.replace(/\s+/g, ""), `block ${index}`).toBe(shown.replace(/\s+/g, ""));
    }
  });

  test("says in Chinese what the button does", async ({ page }) => {
    await page.goto("/zh/docs/deployment/docker");
    await expect(page.getByRole("button", { name: "复制代码" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy code" })).toHaveCount(0);
  });

  test("scrolls sideways inside its block, not the page", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto("/docs/deployment/docker");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
});

// One test for each page of the documentation, so a failure names the page and Playwright spreads
// the pages over its workers, each with a budget of its own.
test.describe("links", () => {
  for (const entry of DOCS) {
    // The accessible name of a link is what a browser works out, so this one loads the page.
    test(`point the edit link of ${entry.path} in ${entry.locale} at the page's source`, async ({
      page,
    }) => {
      await page.goto(entry.path);
      const edit = page.getByRole("link", { name: COPY[entry.locale]["doc.edit"] });
      await expect(edit, entry.path).toHaveCount(1);
      const target = await edit.getAttribute("href");
      // A page's source is a Markdown file, or an MDX file for a page written in MDX.
      expect(target, entry.path).toMatch(
        new RegExp(`^${GITHUB}/edit/main/(docs|apps/site/content)/.+\\.mdx?$`),
      );
      if (entry.locale === "zh-CN") expect(target).toContain("/zh-CN/");
    });

    // What a page links to is in its HTML: no browser is needed to read it.
    test(`between pages keep the language of ${entry.path} in ${entry.locale}`, async ({
      request,
    }) => {
      const internal = await readPage(request, entry.path, (document) =>
        inMain(document, "a[href^='/']").map((link) => link.getAttribute("href") ?? ""),
      );
      for (const target of internal) {
        if (entry.locale === "zh-CN") {
          expect(target, `${entry.path} -> ${target}`).toMatch(/^\/zh(\/|$|#)/);
        } else expect(target, `${entry.path} -> ${target}`).not.toMatch(/^\/zh(\/|$)/);
      }
    });
  }

  test("between pages are found at all: the documentation holds more than twenty of them", async () => {
    // What no test of one page can notice: that the selector, which those tests rely on, finds
    // nothing at all. Read from the files the build wrote, which is what the server serves.
    let seen = 0;
    for (const entry of DOCS) {
      const html = readFileSync(resolve(DIST, `${entry.path.slice(1)}.html`), "utf8");
      seen += await readHtml(html, (document) => inMain(document, "a[href^='/']").length);
    }
    expect(seen).toBeGreaterThan(20);
  });
});

// Each of these reads the page's HTML alone (`request.get`).
test.describe("the page itself", () => {
  for (const doc of DOCS) {
    test(`${doc.path} in ${doc.locale} has one main heading, whose text is the title of the page`, async ({
      request,
    }) => {
      const { headings, title, heading } = await readPage(request, doc.path, (document) => ({
        headings: document.querySelectorAll('h1, [role="heading"][aria-level="1"]').length,
        title: document.title,
        heading: document.querySelector("h1")?.textContent ?? "",
      }));
      expect(headings, doc.path).toBe(1);
      expect(title, doc.path).toContain(heading.trim().replace(/\s+/g, " ").slice(0, 8));
    });

    test(`${doc.path} in ${doc.locale} never skips a level of heading`, async ({ request }) => {
      const levels = await readPage(request, doc.path, (document) =>
        inMain(document, "h1, h2, h3, h4, h5, h6").map((heading) =>
          Number(heading.tagName.slice(1)),
        ),
      );
      let seen = 0;
      for (const level of levels) {
        expect(level, `${doc.path}: ${levels.join(",")}`).toBeLessThanOrEqual(seen + 1);
        seen = Math.max(seen, level);
      }
    });

    test(`${doc.path} in ${doc.locale} gives every image a description`, async ({ request }) => {
      const bad = await readPage(request, doc.path, (document) =>
        inMain(document, "img")
          .filter((image) => (image.getAttribute("alt") ?? "").trim() === "")
          .map((image) => image.getAttribute("src")),
      );
      expect(bad, doc.path).toEqual([]);
    });

    test(`${doc.path} in ${doc.locale} gives every table a header`, async ({ request }) => {
      const headless = await readPage(
        request,
        doc.path,
        (document) =>
          inMain(document, "table").filter((table) => table.querySelector("th") === null).length,
      );
      expect(headless, doc.path).toBe(0);
    });
  }
});
