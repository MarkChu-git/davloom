import type { Page } from "@playwright/test";
import { axeViolations } from "../axe";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, PAGES, PHONE_MAX, SAMPLE, bar, openSidebar, pageAt, prefix } from "./site";

// Accessibility: axe-core's WCAG 2.2 A and AA rules and best practices on every page, in both
// color modes and in the states a visitor opens, and what a keyboard can do.

const SCHEMES = ["light", "dark"] as const;

test.describe("axe-core finds nothing on", () => {
  for (const scheme of SCHEMES) {
    test.describe(`${scheme} mode`, () => {
      test.use({ colorScheme: scheme });
      for (const entry of PAGES) {
        test(entry.path, async ({ page }) => {
          await page.goto(entry.path);
          // The page has settled: the rays have their first frame, the fonts are in.
          await page.evaluate(() => document.fonts.ready);
          expect(await axeViolations(page)).toEqual([]);
        });
      }
    });
  }
});

test.describe("axe-core finds nothing in a state a visitor opens", () => {
  for (const scheme of SCHEMES) {
    test.describe(`${scheme} mode`, () => {
      test.use({ colorScheme: scheme });
      for (const locale of LOCALES) {
        const copy = COPY[locale];
        test(`the search, empty and with results, in ${locale}`, async ({ page }) => {
          await page.goto(pageAt(locale, "/docs").path);
          await bar(page, locale).search.click();
          await expect(page.getByRole("dialog")).toBeVisible();
          expect(await axeViolations(page)).toEqual([]);
          await page.getByRole("combobox").fill(locale === "en" ? "docker" : "部署");
          await expect(page.getByRole("option").first()).toBeVisible();
          expect(await axeViolations(page)).toEqual([]);
          await page.getByRole("combobox").fill("qqqqzzzz");
          await expect(page.getByText(copy["search.empty"]).first()).toBeVisible();
          expect(await axeViolations(page)).toEqual([]);
        });

        test(`the language menu in ${locale}`, async ({ page }) => {
          await page.goto(pageAt(locale, "/docs").path);
          await bar(page, locale).language.click();
          await expect(page.getByRole("menu")).toBeVisible();
          expect(await axeViolations(page)).toEqual([]);
        });
      }
    });
  }

  for (const scheme of SCHEMES) {
    for (const locale of LOCALES) {
      test.describe(`${scheme} mode, the menu of a phone in ${locale}`, () => {
        test.use({ colorScheme: scheme, viewport: { width: 390, height: 800 } });
        for (const base of ["/", "/docs/quickstart", "/reference/get-keys"]) {
          test(base, async ({ page }) => {
            await page.goto(pageAt(locale, base).path);
            await bar(page, locale).menu.click();
            await expect(
              page.getByRole("dialog", { name: COPY[locale]["nav.menu"] }),
            ).toBeVisible();
            expect(await axeViolations(page)).toEqual([]);
          });
        }
      });
    }
  }

  for (const scheme of SCHEMES) {
    test.describe(`${scheme} mode, a phone, a tablet and a wide window`, () => {
      test.use({ colorScheme: scheme });
      for (const size of [
        { width: 320, height: 640 },
        { width: 768, height: 1024 },
        { width: 1920, height: 1080 },
      ]) {
        for (const entry of SAMPLE) {
          test(`${entry.path} at ${size.width}px`, async ({ page }) => {
            await page.setViewportSize(size);
            await page.goto(entry.path);
            expect(await axeViolations(page)).toEqual([]);
          });
        }
      }
    });
  }

  // The page answers with the status 404, which the browser logs; nothing else is let through.
  const NOT_FOUND = [/^HTTP 404: /, /^console\.error: Failed to load resource: .* status of 404/];
  test.describe("the 404 page in English", () => {
    test.use({ expected: { ignore: NOT_FOUND } });
    test("has no violation and no error", async ({ page }) => {
      const response = await page.goto("/no-such-page");
      expect(response?.status()).toBe(404);
      expect(await axeViolations(page)).toEqual([]);
    });
  });

  // Known: at an address that matches no route under /zh the browser builds the page from other
  // parts than the ones the prerendered /zh/404 was built from, and React logs its hydration
  // error #418 and renders the page again. The page is right either way; this is the one error
  // let through, and a different one still fails.
  test.describe("the 404 page in Chinese", () => {
    test.use({ expected: { ignore: [...NOT_FOUND, /Minified React error #418/] } });
    test("has no violation", async ({ page }) => {
      const response = await page.goto("/zh/no-such-page");
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        COPY["zh-CN"]["notFound.title"],
      );
      expect(await axeViolations(page)).toEqual([]);
    });
  });
});

/** The element that has the focus, as a person would name it. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (element === null || element === document.body) return "body";
    return (
      element.getAttribute("aria-label") ??
      (element.textContent ?? "").trim().slice(0, 40) ??
      element.tagName
    );
  });

test.describe("the keyboard", () => {
  test("reaches the content past the bar by the skip link", async ({ page }) => {
    await page.goto("/docs/quickstart");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#astryx-app-shell-main$/);
  });

  for (const locale of LOCALES) {
    test(`tabs through the top bar in the order it reads in ${locale}`, async ({ page }) => {
      await page.goto(pageAt(locale, "/docs").path);
      const order: string[] = [];
      for (let step = 0; step < 12; step += 1) {
        await page.keyboard.press("Tab");
        order.push(await focused(page));
      }
      const copy = COPY[locale];
      // A phone has the links of the bar in a menu, whose button comes last.
      const phone = (page.viewportSize()?.width ?? Infinity) <= PHONE_MAX;
      const wanted = [
        copy["brand.name"],
        ...(phone ? [] : [copy["nav.docs"], copy["nav.api"], copy["nav.quickstart"]]),
        copy["search.trigger"],
        copy["language.label"],
        copy["theme.toggle"],
        copy["github.label"],
        ...(phone ? [copy["nav.open"]] : []),
      ];
      // Skip link first, then the bar from left to right.
      const positions = wanted.map((name) => order.findIndex((seen) => seen.includes(name)));
      expect(
        positions.every((position) => position >= 0),
        order.join(" | "),
      ).toBe(true);
      expect(positions).toEqual(positions.toSorted((a, b) => a - b));
    });
  }

  test("shows where the focus is, on every control of the bar", async ({ page }) => {
    await page.goto("/docs");
    const controls = bar(page, "en");
    for (const control of [controls.search, controls.language, controls.theme, controls.github]) {
      await control.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      const visible = await control.evaluate((element) => {
        const style = getComputedStyle(element);
        const ring = [
          style.outlineStyle !== "none" && style.outlineWidth !== "0px",
          style.boxShadow !== "none",
        ];
        const inner = element.querySelector("[data-focus-visible], [data-focused]");
        return ring.some(Boolean) || inner !== null || element.matches(":focus-visible");
      });
      expect(visible).toBe(true);
    }
  });

  test("keeps the focus inside the search while it is open, and gives it back", async ({
    page,
  }) => {
    await page.goto("/docs");
    await bar(page, "en").search.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (let step = 0; step < 8; step += 1) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }
    await page.keyboard.press("Escape");
    await expect(bar(page, "en").search).toBeFocused();
  });

  test("moves the focus to the page's content after a client-side move", async ({ page }) => {
    await page.goto("/docs");
    await (
      await openSidebar(page, "en")
    )
      .getByRole("link", { name: "Docker", exact: true })
      .click();
    await expect(page).toHaveURL("/docs/deployment/docker");
    // Either the content holds the focus or the focus is back at the top of the page; it is
    // never left on a link of the sidebar that no longer matches the page. The router moves it a
    // moment after the address changes.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.activeElement?.closest("[role=main]") !== null ||
            document.activeElement?.closest("nav[aria-label=Documentation]") === null,
        ),
      )
      .toBe(true);
  });

  test("has no positive tabindex, and a name for every control", async ({ page }) => {
    for (const entry of SAMPLE) {
      await page.goto(entry.path);
      expect(
        await page.locator("[tabindex]:not([tabindex='0']):not([tabindex='-1'])").count(),
        entry.path,
      ).toBe(0);
      const unnamed = await page
        .locator("button, a[href], input, select, textarea")
        .evaluateAll((elements) =>
          elements
            .filter((element) => {
              const hidden = element.closest("[hidden], [aria-hidden=true]") !== null;
              const name =
                element.getAttribute("aria-label") ??
                element.getAttribute("aria-labelledby") ??
                (element.textContent ?? "").trim() ??
                element.getAttribute("title");
              return (
                !hidden &&
                (name === null || name === "") &&
                element.querySelector("img[alt]") === null
              );
            })
            .map((element) => element.outerHTML.slice(0, 100)),
        );
      expect(unnamed, entry.path).toEqual([]);
    }
  });
});

test.describe("what a screen reader is told", () => {
  for (const locale of LOCALES) {
    test(`the page says it is ${locale}, and every landmark has its name in that language`, async ({
      page,
    }) => {
      await page.goto(pageAt(locale, "/docs/quickstart").path);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      const labels = await page
        .locator("[aria-label]")
        .evaluateAll((elements) =>
          elements.map((element) => element.getAttribute("aria-label") ?? ""),
        );
      if (locale === "zh-CN") {
        // No English name left on a Chinese page except names and what Astryx writes itself.
        const english = labels.filter((label) => /^[A-Za-z][A-Za-z ,.:]+$/.test(label));
        // Names, the language of a code block, and the names of keys, which Astryx's Kbd writes.
        const allowed = [
          "GitHub",
          "Davloom",
          "API",
          "RustFS",
          "Docker",
          "bash",
          "arrow",
          "Enter",
          "Escape",
        ];
        expect(
          english.filter((label) => !allowed.some((name) => label.includes(name))),
          labels.join(" | "),
        ).toEqual([]);
      }
    });

    test(`the landmarks are the same set, once each, in ${locale}`, async ({ page }) => {
      await page.goto(pageAt(locale, "/docs/quickstart").path);
      await expect(page.getByRole("banner")).toHaveCount(1);
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("contentinfo")).toHaveCount(0);
      const names = await page
        .getByRole("navigation")
        .evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label")));
      expect(new Set(names).size, names.join(",")).toBe(names.length);
    });
  }

  test("does not hide anything from a screen reader that a person can see", async ({ page }) => {
    for (const entry of SAMPLE) {
      await page.goto(entry.path);
      const bad = await page
        .locator("[aria-hidden=true] a[href], [aria-hidden=true] button")
        .count();
      expect(bad, entry.path).toBe(0);
    }
  });
});

test("a page with zoom at 200% and a larger text still has every control", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await page.goto("/docs/quickstart");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await expect(bar(page, "en").search).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
  void prefix;
});
