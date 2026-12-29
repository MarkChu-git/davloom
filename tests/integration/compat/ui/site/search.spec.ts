import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  COPY,
  GRAPH_BASE,
  LOCALES,
  PAGES,
  bar,
  pageAt,
  prefix,
  sidebarOf,
  withoutZh,
  type Locale,
} from "./site";

// The search: how it opens, what it finds in each language, how a result is chosen, and that it
// gives the page back the way it found it.

const dialog = (page: Page, locale: Locale) =>
  page.getByRole("dialog", { name: COPY[locale]["search.dialog"] });
const input = (page: Page) => page.getByRole("combobox");
const results = (page: Page) => page.getByRole("option");

/** The pages of the documentation, as the sidebar of the documentation's first page lists them. */
const sidebarPages = async (page: Page, locale: Locale) => {
  await page.goto(`${prefix(locale)}/docs`);
  const links = await sidebarOf(page, locale)
    .locator("a[href]")
    .evaluateAll((anchors) =>
      anchors.map((link) => ({
        name: (link.textContent ?? "").trim(),
        href: link.getAttribute("href") ?? "",
      })),
    );
  // The sidebar ends with the map of the links between pages, which is not a page to search, and
  // links to another site, such as the source code, are no pages either.
  return links.filter((link) => link.href.startsWith("/") && withoutZh(link.href) !== GRAPH_BASE);
};

const modifier = process.platform === "darwin" ? "Meta" : "Control";

test.describe("opening it", () => {
  for (const locale of LOCALES) {
    const home = pageAt(locale, "/");
    test(`opens from its button in ${locale}`, async ({ page }) => {
      await page.goto(home.path);
      await bar(page, locale).search.click();
      await expect(dialog(page, locale)).toBeVisible();
      await expect(input(page)).toBeFocused();
      await expect(input(page)).toHaveAttribute("placeholder", COPY[locale]["search.placeholder"]);
    });

    for (const key of ["Control+k", "Meta+k", "/"]) {
      test(`opens on ${key} in ${locale}`, async ({ page }) => {
        await page.goto(pageAt(locale, "/docs/quickstart").path);
        await page.locator("body").click({ position: { x: 5, y: 300 } });
        await page.keyboard.press(key);
        await expect(dialog(page, locale)).toBeVisible();
        await expect(input(page)).toBeFocused();
      });
    }
  }

  // One test for each kind of page, so each has a budget of its own and a failure names the page.
  for (const path of [
    "/",
    "/docs",
    "/docs/deployment/docker",
    "/reference",
    "/reference/get-keys",
    "/zh/docs",
  ]) {
    test(`opens from the shortcut on ${path}`, async ({ page }) => {
      await page.goto(path);
      await page.keyboard.press(`${modifier}+k`);
      await expect(page.getByRole("dialog")).toBeVisible();
      // A visitor presses Escape once the dialog has the focus; before that, a software-drawn
      // browser hands the key to the page behind it.
      await expect(input(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    });
  }

  test("does not take a slash typed in the search itself", async ({ page }) => {
    await page.goto("/docs");
    await page.keyboard.press("/");
    await input(page).fill("a");
    await page.keyboard.press("/");
    await expect(input(page)).toHaveValue("a/");
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("opens again after it was closed, empty", async ({ page }) => {
    await page.goto("/docs");
    await page.keyboard.press("/");
    await input(page).fill("docker");
    await page.keyboard.press("Escape");
    await page.keyboard.press("/");
    await expect(input(page)).toBeFocused();
    await expect(input(page)).toHaveValue("");
  });

  for (const locale of LOCALES) {
    test(`lists the pages of the documentation before anything is typed in ${locale}`, async ({
      page,
    }) => {
      const pages = await sidebarPages(page, locale);
      await bar(page, locale).search.click();
      await expect(results(page)).toHaveCount(pages.length);
      await expect(input(page)).toHaveAttribute("placeholder", COPY[locale]["search.placeholder"]);
      await expect(
        page.getByRole("combobox", { name: COPY[locale]["search.dialog"] }),
      ).toBeVisible();
    });
  }
});

test.describe("closing it", () => {
  test("closes on Escape and gives the focus back to what had it", async ({ page }) => {
    await page.goto("/docs");
    const trigger = bar(page, "en").search;
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(dialog(page, "en")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page, "en")).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("closes on a click outside of it", async ({ page }) => {
    await page.goto("/docs");
    await bar(page, "en").search.click();
    await expect(dialog(page, "en")).toBeVisible();
    // Once the field has focus the palette has finished opening and listens for a click outside.
    await expect(input(page)).toBeFocused();
    await page.mouse.click(4, 600);
    await expect(dialog(page, "en")).toBeHidden();
  });

  test("keeps the page where it was", async ({ page }) => {
    await page.goto("/docs/deployment/docker");
    // Mobile WebKit has no mouse wheel; the page scrolls the same way from its own script.
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    const before = await page.evaluate(() => window.scrollY);
    await page.keyboard.press("/");
    await page.keyboard.press("Escape");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before, -1);
  });
});

test.describe("finding", () => {
  // One test for each page of the documentation, so each has a budget of its own and a failure
  // names the page. The title it searches for is the one the sidebar gives the page.
  for (const entry of PAGES.filter((candidate) => candidate.kind === "docs")) {
    const locale = entry.locale;
    test(`finds ${entry.path} by its title in ${locale}, and goes to it`, async ({ page }) => {
      const pages = await sidebarPages(page, locale);
      expect(pages.length).toBeGreaterThanOrEqual(11);
      const target = pages.find((candidate) => candidate.href === entry.path);
      expect(target, `${entry.path} is in the sidebar`).toBeDefined();
      if (target === undefined) return;
      // The sidebar was read on the first page of the documentation, and the search starts there.
      await bar(page, locale).search.click();
      await input(page).fill(target.name);
      const hit = results(page).filter({ hasText: target.name }).first();
      await expect(hit, `a result for ${target.name}`).toBeVisible();
      await hit.click();
      await expect(page).toHaveURL(
        new RegExp(`${target.href.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")}(#.*)?$`),
      );
      await expect(dialog(page, locale)).toBeHidden();
      // The page is drawn before the test ends: a page with a formula waits for the formula
      // engine, and a request cut off by the end of the test is a warning in the console.
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    });
  }

  test("finds an operation of the API by its title and by its path", async ({ page }) => {
    await page.goto("/");
    await bar(page, "en").search.click();
    await input(page).fill("Create a key");
    await results(page).filter({ hasText: "Create a key" }).first().click();
    await expect(page).toHaveURL(/\/reference\/post-keys$/);
    // The address changes before the page is drawn, and each page brings a shell of its own: a
    // dialog opened on the page being left goes with it.
    await expect(page.getByRole("heading", { level: 1, name: "Create a key" })).toBeVisible();
    await bar(page, "en").search.click();
    await input(page).fill("/api/mounts");
    await expect(results(page).first()).toBeVisible();
  });

  test("finds a heading in the middle of a page and jumps to it", async ({ page }) => {
    await page.goto("/docs");
    await bar(page, "en").search.click();
    await input(page).fill("reverse proxy");
    await results(page).filter({ hasText: "Behind a reverse proxy" }).first().click();
    await expect(page).toHaveURL(/\/docs\/deployment\/docker#behind-a-reverse-proxy$/);
    const heading = page.locator("#behind-a-reverse-proxy");
    await expect(heading).toBeInViewport();
    const [top, barBottom] = await Promise.all([
      heading.evaluate((element) => element.getBoundingClientRect().top),
      bar(page, "en").nav.evaluate((element) => element.getBoundingClientRect().bottom),
    ]);
    // The heading lands clear of the top bar, not under it.
    expect(top).toBeGreaterThanOrEqual(barBottom - 1);
  });

  test("finds Chinese words, and a heading by them", async ({ page }) => {
    await page.goto("/zh/docs");
    await bar(page, "zh-CN").search.click();
    await input(page).fill("反向代理");
    await results(page).filter({ hasText: "放在反向代理之后" }).first().click();
    // The anchor keeps the heading's Chinese words, which the address holds percent-encoded.
    await expect(page).toHaveURL(/\/zh\/docs\/deployment\/docker#.+$/);
    expect(decodeURIComponent(new URL(page.url()).hash)).toBe("#放在反向代理之后");
    const id = decodeURIComponent(new URL(page.url()).hash.slice(1));
    const heading = page.locator(`[id="${id}"]`);
    await expect(heading).toHaveText("放在反向代理之后");
    await expect(heading).toBeInViewport();
  });

  test("does not mix the languages: English words find nothing among the Chinese pages", async ({
    page,
  }) => {
    await page.goto("/zh/docs");
    await bar(page, "zh-CN").search.click();
    await input(page).fill("without docker");
    // The empty answer is the one to wait for: the list before the query had every page in it.
    await expect(results(page)).toHaveCount(0);
  });

  test("says so when nothing matches, and recovers when the words change", async ({ page }) => {
    await page.goto("/docs");
    await bar(page, "en").search.click();
    await input(page).fill("qqqqzzzz");
    // The same words sit in a live region, for a screen reader; the one in the dialog is the one to see.
    await expect(dialog(page, "en").getByText(COPY.en["search.empty"])).toBeVisible();
    await expect(results(page)).toHaveCount(0);
    await input(page).fill("docker");
    await expect(dialog(page, "en").getByText(COPY.en["search.empty"])).toBeHidden();
    await expect(results(page).first()).toBeVisible();
  });

  test("ignores case and surrounding spaces", async ({ page }) => {
    await page.goto("/docs");
    await bar(page, "en").search.click();
    await input(page).fill("   DOCKER  ");
    await expect(results(page).first()).toBeVisible();
  });

  test("takes odd input without breaking", async ({ page }) => {
    await page.goto("/docs");
    await bar(page, "en").search.click();
    for (const text of [
      "<script>alert(1)</script>",
      "((((",
      "\\",
      "%",
      "a".repeat(500),
      "😀",
      "    ",
    ]) {
      await input(page).fill(text);
      await expect(page.getByRole("dialog")).toBeVisible();
    }
  });
});

test.describe("choosing with the keyboard", () => {
  test("moves through the results with the arrow keys and opens one with Enter", async ({
    page,
  }) => {
    await page.goto("/docs");
    await page.keyboard.press("/");
    await input(page).fill("docker");
    const count = await results(page).count();
    expect(count).toBeGreaterThan(1);
    await page.keyboard.press("ArrowDown");
    const active = await input(page).getAttribute("aria-activedescendant");
    await page.keyboard.press("ArrowDown");
    expect(await input(page).getAttribute("aria-activedescendant")).not.toBe(active);
    await page.keyboard.press("ArrowUp");
    expect(await input(page).getAttribute("aria-activedescendant")).toBe(active);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page).not.toHaveURL(/\/docs$/);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 700 }, hasTouch: true });

  test("opens inside the window, finds a page and goes to it", async ({ page }) => {
    await page.goto("/docs");
    await bar(page, "en").search.tap();
    const box = await dialog(page, "en").boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360.5);
    await input(page).fill("quickstart");
    await results(page).first().tap();
    await expect(page).toHaveURL(/\/docs\/quickstart/);
  });
});
