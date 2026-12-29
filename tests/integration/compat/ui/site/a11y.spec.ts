import type { Page } from "@playwright/test";
import { axeViolations } from "../axe";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, PAGES, PHONE_MAX, SAMPLE, bar, openSidebar, pageAt } from "./site";

// Accessibility: axe-core's WCAG 2.2 A and AA rules and best practices on every page, in both
// color modes and in the states a visitor opens, and what a keyboard can do.

const SCHEMES = ["light", "dark"] as const;

/**
 * Waits until what has just opened stands still. A panel that slides or grows into place is partly
 * outside the window or under another layer while it moves, and axe-core measures what shows at
 * that instant: it then reports touch targets as too small that are not once the panel has
 * arrived, which is when a visitor can press them.
 */
const settled = (page: Page): Promise<unknown> =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );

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
          await settled(page);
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
          await settled(page);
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
            await settled(page);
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
    for (const path of ["/no-such-page", "/a/b/c", "/fr/docs"]) {
      test(`${path} has no violation and no error`, async ({ page }) => {
        const response = await page.goto(path);
        expect(response?.status()).toBe(404);
        expect(await axeViolations(page)).toEqual([]);
      });
    }
  });

  // Every unknown address hydrates the prerendered 404 without an error, whatever its depth.
  test.describe("the 404 page in Chinese", () => {
    test.use({ expected: { ignore: NOT_FOUND } });
    for (const path of ["/zh/no-such-page", "/zh/a/b/c", "/zh/zh", "/zh/zh/docs"]) {
      test(`${path} has no violation and no error`, async ({ page }) => {
        const response = await page.goto(path);
        expect(response?.status()).toBe(404);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(
          COPY["zh-CN"]["notFound.title"],
        );
        expect(await axeViolations(page)).toEqual([]);
      });
    }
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

/** Goes to the section "Deploy by hand" by the search, opened from the keyboard. */
const searchForSection = async (page: Page) => {
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("by hand");
  await page.getByRole("option", { name: "Deploy by hand" }).first().click();
};

test.describe("the keyboard", () => {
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
        return ring.some(Boolean) || inner !== null;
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

  // Each way to a section of another page. The page as a whole must not hold the focus there: it is
  // a place before the section, and the next Tab would take the reader back to the top.
  const SECTION = "/docs/deployment/cloudflare#deploy-with-the-button";
  const toSection = async (page: Page) =>
    page.getByRole("main").locator(`a[href="${SECTION}"]`).first().click();
  const WAYS: readonly [string, string, (page: Page) => Promise<void>][] = [
    ["a link in the text", SECTION, toSection],
    [
      "a link, with a key pressed while the page loads,",
      SECTION,
      async (page) => {
        // The next page's code is held until the key is pressed, however slow the machine is.
        const pressed = Promise.withResolvers<void>();
        await page.route("**/*.js", async (route) => {
          await pressed.promise;
          await route.continue();
        });
        await page.getByRole("main").locator(`a[href="${SECTION}"]`).first().focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(SECTION);
        // The page before is still the one shown.
        expect(await page.locator("#deploy-with-the-button").count()).toBe(0);
        // A key that does not scroll: Chromium would go on scrolling the page drawn meanwhile.
        await page.keyboard.press("Shift");
        pressed.resolve();
        await expect(page.locator("#deploy-with-the-button")).toBeFocused();
      },
    ],
    [
      "the browser's back button",
      SECTION,
      async (page) => {
        await page.goto(SECTION);
        await expect(page.locator("#deploy-with-the-button")).toBeInViewport();
        // From where the page is: a click would scroll to the link first, and going back returns
        // to the place the reader left.
        const up = page.getByRole("main").locator('a[href="/docs"]').first();
        await up.evaluate((link) => link.focus({ preventScroll: true }));
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL("/docs");
        await expect(page.getByRole("main")).toBeFocused();
        await page.goBack();
      },
    ],
    [
      "the browser's back button, after a link to it,",
      SECTION,
      async (page) => {
        await toSection(page);
        await expect(page).toHaveURL(SECTION);
        await expect(page.locator("#deploy-with-the-button")).toBeInViewport();
        const next = page.getByRole("main").getByRole("link", { name: /^Next:/ });
        await next.evaluate((link) => link.focus({ preventScroll: true }));
        await page.keyboard.press("Enter");
        await expect(page).not.toHaveURL(SECTION);
        await expect(page.getByRole("main")).toBeFocused();
        await page.goBack();
      },
    ],
    [
      "the search, opened from a link",
      "/docs/deployment/cloudflare#deploy-by-hand",
      async (page) => {
        await page.getByRole("main").locator("a[href]").first().focus();
        await searchForSection(page);
      },
    ],
    [
      "the search, after a followed link",
      "/docs/deployment/cloudflare#deploy-by-hand",
      async (page) => {
        await page.getByRole("main").locator('a[href="/docs"]').first().click();
        await expect(page).toHaveURL("/docs");
        await expect(page.getByRole("main")).toBeFocused();
        await searchForSection(page);
      },
    ],
  ];
  for (const [way, target, go] of WAYS) {
    test(`goes on from the section that ${way} leads to, not from the top`, async ({ page }) => {
      await page.goto("/docs/quickstart");
      await go(page);
      await expect(page).toHaveURL(target);
      await expect(page.locator(target.slice(target.indexOf("#")))).toBeInViewport();
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(page.getByRole("main")).not.toBeFocused();
      const scrolled = () => page.evaluate(() => window.scrollY);
      const before = await scrolled();
      expect(before).toBeGreaterThan(0);
      await page.keyboard.press("Tab");
      // The section's first control may need a little scrolling, never a return to the top.
      expect(await scrolled()).toBeGreaterThan(before / 2);
    });
  }

  test("has no positive tabindex", async ({ page }) => {
    for (const entry of SAMPLE) {
      await page.goto(entry.path);
      expect(
        await page.locator("[tabindex]:not([tabindex='0']):not([tabindex='-1'])").count(),
        entry.path,
      ).toBe(0);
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

  for (const entry of PAGES) {
    test(`does not hide anything from a screen reader that a person can see on ${entry.path}`, async ({
      page,
    }) => {
      await page.goto(entry.path);
      // The pages inside a closed folder of the sidebar are hidden from everyone: the folder's
      // list is inert and clipped to nothing. Anything else hidden from a screen reader is a
      // mistake, and so is a link of a closed folder that shows on the screen.
      const bad = await page
        .locator("[aria-hidden=true] a[href], [aria-hidden=true] button")
        .evaluateAll((elements) =>
          elements
            .filter((element) => {
              if (element.closest("[inert]") === null) return true;
              if (!element.checkVisibility({ visibilityProperty: true })) return false;
              // What is left of the element once every ancestor that clips its overflow has cut it.
              const shown = element.getBoundingClientRect();
              let { left, top, right, bottom } = shown;
              for (let at = element.parentElement; at !== null; at = at.parentElement) {
                const style = getComputedStyle(at);
                if (style.overflowX === "visible" && style.overflowY === "visible") continue;
                const clip = at.getBoundingClientRect();
                if (style.overflowX !== "visible") {
                  left = Math.max(left, clip.left);
                  right = Math.min(right, clip.right);
                }
                if (style.overflowY !== "visible") {
                  top = Math.max(top, clip.top);
                  bottom = Math.min(bottom, clip.bottom);
                }
              }
              return right - left > 0 && bottom - top > 0;
            })
            .map((element) => element.textContent),
        );
      expect(bad, entry.path).toEqual([]);
    });
  }
});

test.describe("the sidebar beside the page", () => {
  test.skip(
    ({ viewport }) => viewport !== null && viewport.width <= PHONE_MAX,
    "a phone has the sidebar's links in its menu, which the phone's menu tests check",
  );

  for (const locale of LOCALES) {
    // The reference has the longest sidebar, longer than any window: its last links start out
    // below the window, where axe-core cannot see them and only a scroll brings them.
    for (const [base, name] of [
      ["/reference/get-keys", "nav.apiReference"],
      ["/docs/quickstart", "nav.documentation"],
    ] as const) {
      test(`scrolls to its last link, and axe-core finds nothing on the way, on ${base} in ${locale}`, async ({
        page,
      }) => {
        await page.goto(pageAt(locale, base).path);
        await page.evaluate(() => document.fonts.ready);
        const within = `nav[aria-label="${COPY[locale][name]}"]`;
        const sidebar = page.locator(within).first();
        // The links a visitor can reach: those of a closed folder are inert and shown to no one.
        const links = sidebar.locator("a[href]:not([inert] *)");
        const last = links.last();
        // The wheel turns over the top of the sidebar, which the window always shows.
        const box = await sidebar.boundingBox();
        if (box === null) throw new Error("The sidebar has no box");
        await page.mouse.move(box.x + box.width / 2, box.y + 40);
        for (let step = 0; step < 20; step += 1) {
          expect(await axeViolations(page, within), `after ${step} turns of the wheel`).toEqual([]);
          if (await last.evaluate(reachable)) break;
          await page.mouse.wheel(0, 300);
          // Smooth scrolling moves the list over a few frames.
          await page.waitForTimeout(150);
        }
        expect(await last.evaluate(reachable), await last.innerText()).toBe(true);
        expect(await axeViolations(page, within)).toEqual([]);
      });
    }
  }
});

/** Whether the whole element shows, inside the window and inside every box that cuts it. */
const reachable = (element: Element): boolean => {
  const box = element.getBoundingClientRect();
  if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) {
    return false;
  }
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const clip = at.getBoundingClientRect();
    if (box.top < clip.top - 0.5 || box.bottom > clip.bottom + 0.5) return false;
  }
  return true;
};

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
});
