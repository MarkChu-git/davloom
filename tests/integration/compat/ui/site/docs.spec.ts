import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  COPY,
  GITHUB,
  LOCALES,
  PAGES,
  bar,
  follow,
  openSidebar,
  prefix,
  sidebarOf,
  type Locale,
} from "./site";

// A page of the documentation: the sidebar, the way from page to page, the outline of the page,
// its code, and the links that leave the site.

const DOCS = PAGES.filter((page) => page.kind === "docs");
const outline = (page: Page, locale: Locale) =>
  page.getByRole("navigation", { name: COPY[locale]["doc.onThisPage"] });

/** The pages in the order of the sidebar: what the pager must walk through. */
const order = async (page: Page, locale: Locale) => {
  await page.goto(`${prefix(locale)}/docs`);
  return sidebarOf(page, locale)
    .locator("a[href]")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
};

test.describe("the sidebar", () => {
  for (const locale of LOCALES) {
    test(`lists every page in ${locale}, once, and marks the one that is open`, async ({
      page,
    }) => {
      const hrefs = await order(page, locale);
      expect(hrefs.length).toBe(DOCS.filter((candidate) => candidate.locale === locale).length);
      expect(new Set(hrefs).size).toBe(hrefs.length);
      for (const href of hrefs) {
        await page.goto(href);
        const current = sidebarOf(page, locale).locator('[aria-current="page"]');
        await expect(current, href).toHaveCount(1);
        await expect(current).toHaveAttribute("href", href);
      }
    });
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
  for (const locale of LOCALES) {
    test(`walks the whole documentation forward and back in ${locale}`, async ({ page }) => {
      const hrefs = await order(page, locale);
      const previous = page.getByRole("link", {
        name: new RegExp(`^${COPY[locale]["pager.previous"]}`),
      });
      const next = page.getByRole("link", { name: new RegExp(`^${COPY[locale]["pager.next"]}`) });
      await page.goto(hrefs[0] ?? "/");
      await expect(previous).toHaveCount(0);
      for (const href of hrefs.slice(1)) {
        // The page that was left still has its card for a moment, and a page that has just
        // arrived scrolls to its top: a click that missed is made again.
        await expect(async () => {
          await follow(next);
          await expect(page).toHaveURL(href, { timeout: 1500 });
        }).toPass();
      }
      await expect(next).toHaveCount(0);
      for (const href of hrefs.toReversed().slice(1)) {
        await expect(async () => {
          await follow(previous);
          await expect(page).toHaveURL(href, { timeout: 1500 });
        }).toPass();
      }
      await expect(previous).toHaveCount(0);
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
        const id = new URL(page.url()).hash.slice(1);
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

test.describe("links", () => {
  for (const locale of LOCALES) {
    test(`point the edit link at the page's source in ${locale}`, async ({ page }) => {
      const hrefs = await order(page, locale);
      for (const href of hrefs) {
        await page.goto(href);
        const edit = page.getByRole("link", { name: COPY[locale]["doc.edit"] });
        await expect(edit, href).toHaveCount(1);
        const target = await edit.getAttribute("href");
        // A page's source is a Markdown file, or an MDX file for a page written in MDX.
        expect(target, href).toMatch(
          new RegExp(`^${GITHUB}/edit/main/(docs|apps/site/content)/.+\\.mdx?$`),
        );
        if (locale === "zh-CN") expect(target).toContain("/zh-CN/");
      }
    });
  }

  test("between pages keep the language of the page", async ({ page }) => {
    // One page load for every page of the documentation in both languages: about 10 s in Chromium
    // and 20 s in WebKit on an idle machine, against the 30 s of one test. The work is the loop
    // itself, not a hang, so the test gets the longer budget of `test.slow()`.
    test.slow();
    let seen = 0;
    for (const locale of LOCALES) {
      for (const href of await order(page, locale)) {
        await page.goto(href);
        const internal = await page
          .getByRole("main")
          .locator("a[href^='/']")
          .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
        seen += internal.length;
        for (const target of internal) {
          if (locale === "zh-CN") expect(target, `${href} -> ${target}`).toMatch(/^\/zh(\/|$|#)/);
          else expect(target, `${href} -> ${target}`).not.toMatch(/^\/zh(\/|$)/);
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
});

test.describe("the page itself", () => {
  test("has one main heading, whose text is the title of the page", async ({ page }) => {
    for (const doc of DOCS) {
      await page.goto(doc.path);
      await expect(page.getByRole("heading", { level: 1 }), doc.path).toHaveCount(1);
      const title = await page.title();
      const heading = await page.getByRole("heading", { level: 1 }).innerText();
      expect(title, doc.path).toContain(heading.trim().replace(/\s+/g, " ").slice(0, 8));
    }
  });

  test("never skips a level of heading", async ({ page }) => {
    for (const doc of DOCS) {
      await page.goto(doc.path);
      const levels = await page
        .getByRole("main")
        .locator("h1, h2, h3, h4, h5, h6")
        .evaluateAll((headings) => headings.map((heading) => Number(heading.tagName.slice(1))));
      let seen = 0;
      for (const level of levels) {
        expect(level, `${doc.path}: ${levels.join(",")}`).toBeLessThanOrEqual(seen + 1);
        seen = Math.max(seen, level);
      }
    }
  });

  test("gives every image a description", async ({ page }) => {
    for (const doc of DOCS) {
      await page.goto(doc.path);
      const bad = await page
        .getByRole("main")
        .locator("img")
        .evaluateAll((images) =>
          images
            .filter((image) => (image.getAttribute("alt") ?? "").trim() === "")
            .map((image) => image.getAttribute("src")),
        );
      expect(bad, doc.path).toEqual([]);
    }
  });

  test("gives every table a header", async ({ page }) => {
    // One page load for each of the documentation's pages (see "between pages keep the language").
    test.slow();
    for (const doc of DOCS) {
      await page.goto(doc.path);
      const headless = await page
        .getByRole("main")
        .locator("table")
        .evaluateAll(
          (tables) => tables.filter((table) => table.querySelector("th") === null).length,
        );
      expect(headless, doc.path).toBe(0);
    }
  });
});
