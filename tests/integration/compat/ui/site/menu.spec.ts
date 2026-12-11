import { expect, test } from "./fixtures";
import { COPY, LOCALES, bar, insideWindow, pageAt, prefix } from "./site";

// The menu of a phone: the top bar's links and the sidebar of the page, in one floating panel.

const PHONE = { width: 390, height: 800 } as const;
const panel = (page: import("@playwright/test").Page, locale: "en" | "zh-CN") =>
  page.getByRole("dialog", { name: COPY[locale]["nav.menu"] });

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  for (const locale of LOCALES) {
    test.describe(locale, () => {
      test("opens from its button, inside the window, and says it is open", async ({ page }) => {
        await page.goto(pageAt(locale, "/docs/quickstart").path);
        const { menu, closeMenu } = bar(page, locale);
        await expect(menu).toHaveAttribute("aria-expanded", "false");
        await menu.tap();
        await expect(panel(page, locale)).toBeVisible();
        await expect(closeMenu).toHaveAttribute("aria-expanded", "true");
        expect(await insideWindow(page, panel(page, locale))).toBe(true);
      });

      test("holds the links of the top bar and every page of the documentation", async ({
        page,
      }) => {
        await page.goto(pageAt(locale, "/docs/quickstart").path);
        await bar(page, locale).menu.tap();
        const site = panel(page, locale).getByRole("navigation", {
          name: COPY[locale]["nav.site"],
        });
        // The links of the bar come first, then the sidebar of the page.
        for (const [index, key] of (["nav.docs", "nav.api", "nav.quickstart"] as const).entries()) {
          await expect(site.getByRole("link").nth(index)).toHaveText(COPY[locale][key]);
        }
        const pages = await panel(page, locale)
          .locator("a[href]")
          .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
        expect(pages.filter((href) => href.includes("/docs/")).length).toBeGreaterThanOrEqual(10);
        // A link to another site, such as the source code, has no language of the site.
        for (const href of pages.filter((candidate) => candidate.startsWith("/"))) {
          if (locale === "zh-CN") expect(href).toMatch(/^\/zh(\/|$)/);
          else expect(href).not.toMatch(/^\/zh(\/|$)/);
        }
      });

      test("closes on its button, on Escape and on a click outside", async ({ page }) => {
        await page.goto(pageAt(locale, "/docs/quickstart").path);
        const { menu, closeMenu } = bar(page, locale);
        await menu.tap();
        await closeMenu.tap();
        await expect(panel(page, locale)).toBeHidden();
        await menu.tap();
        await page.keyboard.press("Escape");
        await expect(panel(page, locale)).toBeHidden();
        await expect(menu).toBeFocused();
        await menu.tap();
        await expect(panel(page, locale)).toBeVisible();
        // The panel listens for a tap outside of it once its opening has finished.
        await expect(async () => {
          if (await panel(page, locale).isVisible()) {
            await page.touchscreen.tap(PHONE.width - 4, PHONE.height - 4);
          }
          await expect(panel(page, locale)).toBeHidden({ timeout: 1000 });
        }).toPass();
      });

      test("closes when a link in it is followed, and the next page opens with it closed", async ({
        page,
      }) => {
        await page.goto(pageAt(locale, "/docs/quickstart").path);
        await bar(page, locale).menu.tap();
        await panel(page, locale)
          .getByRole("link", { name: COPY[locale]["nav.api"], exact: true })
          .tap();
        await expect(page).toHaveURL(`${prefix(locale)}/reference`);
        await expect(panel(page, locale)).toBeHidden();
        await expect(bar(page, locale).menu).toHaveAttribute("aria-expanded", "false");
      });

      test("closes when a link to the page that is open is followed", async ({ page }) => {
        const here = pageAt(locale, "/docs/quickstart");
        await page.goto(here.path);
        await bar(page, locale).menu.tap();
        await panel(page, locale)
          .getByRole("link", { name: COPY[locale]["nav.quickstart"], exact: true })
          .first()
          .tap();
        await expect(page).toHaveURL(here.path);
        await expect(panel(page, locale)).toBeHidden();
        await expect(bar(page, locale).menu).toHaveAttribute("aria-expanded", "false");
        // The menu opens again afterwards.
        await bar(page, locale).menu.tap();
        await expect(panel(page, locale)).toBeVisible();
      });
    });
  }

  test("marks the page that is open", async ({ page }) => {
    await page.goto("/docs/deployment/docker");
    await bar(page, "en").menu.tap();
    const current = panel(page, "en").locator('[aria-current="page"]');
    // The section of the bar and the page of the sidebar.
    await expect(current).toHaveText(["Documentation", "Docker"]);
  });

  test("opens on the landing page with the top bar's links alone", async ({ page }) => {
    await page.goto("/");
    await bar(page, "en").menu.tap();
    await expect(panel(page, "en").getByRole("link")).toHaveCount(3);
  });

  test("scrolls inside itself when it is taller than the window", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 420 });
    await page.goto("/docs/quickstart");
    await bar(page, "en").menu.tap();
    const box = await panel(page, "en").boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(420.5);
    const last = panel(page, "en").getByRole("link", { name: "Security" });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });

  test("can be used beside the search, the language and the color mode", async ({ page }) => {
    await page.goto("/docs");
    await bar(page, "en").menu.tap();
    await page.keyboard.press("Escape");
    await bar(page, "en").search.tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    // Escape counts once the dialog has the focus (see search.spec.ts); before that the page behind
    // it gets the key and the open dialog covers the buttons below.
    await expect(page.getByRole("combobox")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await bar(page, "en").theme.tap();
    await bar(page, "en").language.tap();
    await expect(page.getByRole("menu")).toBeVisible();
  });

  test("does not leave the page scrolling sideways while it is open", async ({ page }) => {
    await page.goto("/docs/deployment/docker");
    await bar(page, "en").menu.tap();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
});

test.describe("on a wide window", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const locale of LOCALES) {
    test(`has no menu button, and the links stay in the top bar in ${locale}`, async ({ page }) => {
      await page.goto(pageAt(locale, "/docs").path);
      await expect(bar(page, locale).menu).toBeHidden();
      await expect(
        bar(page, locale).nav.getByRole("link", { name: COPY[locale]["nav.docs"], exact: true }),
      ).toBeVisible();
    });
  }

  test("closes the menu when the window grows past a phone", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/docs");
    await bar(page, "en").menu.click();
    await expect(panel(page, "en")).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(bar(page, "en").menu).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Documentation" }).first()).toBeVisible();
  });
});
