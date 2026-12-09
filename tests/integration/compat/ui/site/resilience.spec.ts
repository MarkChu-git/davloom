import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, bar, pageAt, type Locale } from "./site";

// What a reader sees when a part of the page cannot be had, or the browser refuses what the page
// asks of it: the search that cannot be loaded, a slow search, and a clipboard that says no.

const dialog = (page: Page, locale: Locale) =>
  page.getByRole("dialog", { name: COPY[locale]["search.dialog"] });

/** The failures this spec causes on purpose: a chunk that cannot be fetched. */
const ABORTED = [
  /ERR_FAILED|NS_ERROR|Load request cancelled|Failed to load resource|Blocked by Web Inspector/i,
];

test.describe("a search that cannot be loaded", () => {
  test.use({ expected: { ignore: ABORTED } });

  for (const chunk of ["SearchPalette", "searchFind"] as const) {
    for (const locale of LOCALES) {
      test(`leaves the page as it was when the ${chunk} part is missing, in ${locale}`, async ({
        page,
        context,
      }) => {
        await context.route(`**/assets/${chunk}-*.js`, (route) => route.abort("failed"));
        const home = pageAt(locale, "/docs/quickstart");
        await page.goto(home.path);
        await bar(page, locale).search.click();
        // The dialog never opens, and the page goes on: the title, the bar and the links work.
        await expect(dialog(page, locale)).toHaveCount(0);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(bar(page, locale).search).toBeVisible();
        await page.keyboard.press("/");
        await expect(dialog(page, locale)).toHaveCount(0);
        await bar(page, locale).nav.getByRole("link").first().click();
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      });
    }
  }
});

test.describe("a search that is slow to load", () => {
  for (const locale of LOCALES) {
    test(`opens when its parts arrive, and takes what was typed meanwhile, in ${locale}`, async ({
      page,
      context,
    }) => {
      // Hold the search's parts back for a moment, as a slow connection does.
      const { promise: held, resolve: release } = Promise.withResolvers<void>();
      await context.route(/\/assets\/(SearchPalette|searchFind)-[^/]*\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(pageAt(locale, "/docs/quickstart").path);
      await bar(page, locale).search.click();
      await expect(dialog(page, locale)).toHaveCount(0);
      release();
      await expect(dialog(page, locale)).toBeVisible();
      await expect(page.getByRole("combobox")).toBeFocused();
      await page.getByRole("combobox").fill(locale === "en" ? "docker" : "Docker");
      await expect(page.getByRole("option").first()).toBeVisible();
    });
  }
});

/** Replaces the clipboard with one that keeps what it is asked to write, and may refuse it. */
const stub = (page: Page, refuse: boolean) =>
  page.addInitScript((refused) => {
    const log: string[] = [];
    Object.defineProperty(window, "copiedByPage", { value: log });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (text: string) => {
          log.push(text);
          return refused ? Promise.reject(new Error("denied")) : Promise.resolve();
        },
      },
    });
  }, refuse);

/** What the page asked the clipboard to write, in order. */
const copied = (page: Page): Promise<string[]> =>
  page.evaluate(() => Reflect.get(window, "copiedByPage"));

test.describe("copying when the browser refuses", () => {
  test("a page that was copied says so, and what was copied is its Markdown, in any browser", async ({
    page,
  }) => {
    await stub(page, false);
    await page.goto("/docs/quickstart");
    const button = page.getByRole("button", { name: COPY.en["doc.copyMarkdown"] });
    await button.click();
    await expect(page.getByRole("button", { name: COPY.en["doc.copied"] })).toBeVisible();
    const [text] = await copied(page);
    expect(text).toMatch(/^# Setup guide\n/);
    expect(text?.length).toBeGreaterThan(1000);
    // It offers the copy again a moment later.
    await expect(button).toBeVisible();
  });

  test("a page the browser would not let copy does not say it did", async ({ page }) => {
    await stub(page, true);
    await page.goto("/docs/quickstart");
    const button = page.getByRole("button", { name: COPY.en["doc.copyMarkdown"] });
    await button.click();
    await expect.poll(async () => (await copied(page)).length).toBe(1);
    await expect(page.getByRole("button", { name: COPY.en["doc.copied"] })).toHaveCount(0);
    await expect(button).toBeVisible();
    // And it can be tried again.
    await button.click();
    await expect.poll(async () => (await copied(page)).length).toBe(2);
  });

  test("a block of code that was copied says so, and what was copied is its code, in any browser", async ({
    page,
  }) => {
    await stub(page, false);
    await page.goto("/docs/writing/code");
    const block = page.locator("pre").filter({ hasText: "Hello, ${name}" }).locator("xpath=..");
    await block.getByRole("button", { name: COPY.en["code.copy"] }).click();
    await expect(block.getByRole("button", { name: COPY.en["code.copied"] })).toBeVisible();
    expect(await copied(page)).toEqual(['const name = "Davloom";\nconsole.log(`Hello, ${name}`);']);
  });

  test("a block of code that the browser would not let copy does not say it did", async ({
    page,
  }) => {
    await stub(page, true);
    await page.goto("/docs/writing/code");
    const block = page.locator("pre").filter({ hasText: "Hello, ${name}" }).locator("xpath=..");
    await block.getByRole("button", { name: COPY.en["code.copy"] }).click();
    await expect.poll(async () => (await copied(page)).length).toBe(1);
    await expect(block.getByRole("button", { name: COPY.en["code.copied"] })).toHaveCount(0);
    await expect(block.getByRole("button", { name: COPY.en["code.copy"] })).toBeVisible();
  });
});
