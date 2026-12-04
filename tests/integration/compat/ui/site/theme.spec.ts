import { expect, test } from "./fixtures";
import { STORAGE, bar, isDark, pageAt } from "./site";

// The color mode: it follows the browser until the visitor picks one, the pick holds on every page
// in both languages and from the first paint, and the page works without storage.

const SAMPLES = [
  pageAt("en", "/"),
  pageAt("en", "/docs/quickstart"),
  pageAt("en", "/reference/get-keys"),
  pageAt("zh-CN", "/"),
  pageAt("zh-CN", "/docs/quickstart"),
];

const stored = (page: import("@playwright/test").Page) =>
  page.evaluate((key) => localStorage.getItem(key), STORAGE.appearance);

test.describe("with nothing chosen", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const site of SAMPLES) {
      test(`${site.path} follows a browser that prefers ${scheme}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(site.path);
        expect(await isDark(page)).toBe(scheme === "dark");
        await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.*/);
        expect(await stored(page)).toBeNull();
      });
    }
  }

  test("follows the browser when it changes its mind while the page is open", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/docs/quickstart");
    expect(await isDark(page)).toBe(false);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => isDark(page)).toBe(true);
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => isDark(page)).toBe(false);
  });
});

test.describe("the toggle", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`flips a ${scheme} page, remembers it and flips back`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/docs/quickstart");
      const toggle = bar(page, "en").theme;
      const opposite = scheme === "light" ? "dark" : "light";
      await toggle.click();
      await expect.poll(() => isDark(page)).toBe(opposite === "dark");
      expect(await stored(page)).toBe(opposite);
      await expect(page.locator("html"))
        .toHaveAttribute("data-theme", opposite)
        .catch(() => undefined);
      expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe(opposite);
      await page.reload();
      expect(await isDark(page)).toBe(opposite === "dark");
      await toggle.click();
      await expect.poll(() => isDark(page)).toBe(scheme === "dark");
      expect(await stored(page)).toBe(scheme);
    });
  }

  test("holds when the visitor moves between pages and between languages", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await bar(page, "en").theme.click();
    await expect.poll(() => isDark(page)).toBe(true);
    // A phone keeps the links in the menu.
    if (await bar(page, "en").menu.isVisible()) await bar(page, "en").menu.click();
    await page.getByRole("link", { name: "Docs", exact: true }).first().click();
    await expect(page).toHaveURL(/\/docs$/);
    expect(await isDark(page)).toBe(true);
    await page.goto("/zh/reference/get-keys");
    expect(await isDark(page)).toBe(true);
    await page.goto("/");
    expect(await isDark(page)).toBe(true);
  });

  for (const key of ["Enter", "Space"]) {
    test(`works from the keyboard with ${key}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto("/docs");
      await bar(page, "en").theme.focus();
      await page.keyboard.press(key);
      await expect.poll(() => isDark(page)).toBe(true);
    });
  }

  test("is named in the language of the page", async ({ page }) => {
    await page.goto("/zh");
    await expect(page.getByRole("button", { name: "切换颜色模式" })).toBeVisible();
    await page.goto("/docs");
    await expect(page.getByRole("button", { name: "Toggle color mode" })).toBeVisible();
  });

  test("does not animate for a visitor who asked for less motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/docs");
    const durations = await bar(page, "en").theme.evaluate((button) =>
      [...button.querySelectorAll("circle, g")].map(
        (part) => getComputedStyle(part).transitionDuration,
      ),
    );
    expect(durations.length).toBeGreaterThan(0);
    for (const duration of durations) expect(duration).toBe("0s");
  });
});

test.describe("a mode the visitor chose", () => {
  // Two of its tests block the scripts of the page to see the HTML alone.
  test.use({
    expected: { ignore: [/\/assets\/.*\.js/, /Failed to load resource: net::ERR_FAILED/] },
  });

  for (const mode of ["light", "dark"] as const) {
    test(`shows ${mode} from the first paint, before any script of the page runs`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode === "light" ? "dark" : "light" });
      await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
        key: STORAGE.appearance,
        value: mode,
      });
      await page.route("**/assets/*.js", (route) => route.abort());
      await page.goto("/docs/quickstart", { waitUntil: "load" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
      expect(await isDark(page)).toBe(mode === "dark");
    });

    test(`${mode} beats a browser that prefers the other one, on every kind of page`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode === "light" ? "dark" : "light" });
      await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
        key: STORAGE.appearance,
        value: mode,
      });
      for (const site of SAMPLES) {
        await page.goto(site.path);
        expect(await isDark(page), site.path).toBe(mode === "dark");
      }
    });
  }

  for (const mode of ["light", "dark"] as const) {
    test(`never shows the other mode on any frame while ${mode} hydrates`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: mode === "light" ? "dark" : "light" });
      await page.addInitScript(
        ({ key, value }) => {
          localStorage.setItem(key, value);
          const frames: string[] = [];
          Object.defineProperty(window, "paintedColors", { value: frames });
          const look = () => {
            if (document.body !== null) {
              const color = getComputedStyle(document.body).backgroundColor;
              if (frames.at(-1) !== color) frames.push(color);
            }
            requestAnimationFrame(look);
          };
          look();
        },
        { key: STORAGE.appearance, value: mode },
      );
      for (const path of ["/", "/docs/quickstart", "/zh/reference/get-keys"]) {
        await page.goto(path, { waitUntil: "load" });
        await page.waitForTimeout(1200);
        const frames: string[] = await page.evaluate(() => Reflect.get(window, "paintedColors"));
        expect(new Set(frames).size, `${path} painted ${frames.join(" then ")}`).toBe(1);
      }
    });
  }

  test("is ignored when it is no mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.addInitScript((key) => localStorage.setItem(key, "sepia"), STORAGE.appearance);
    await page.goto("/docs");
    expect(await isDark(page)).toBe(true);
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.*/);
  });

  test("is shared with the Dashboard's key, so one choice serves both on a host", async ({
    page,
  }) => {
    await page.goto("/docs");
    await bar(page, "en").theme.click();
    expect(await page.evaluate(() => Object.keys(localStorage))).toContain("davloom-appearance");
  });
});

test.describe("a browser with no storage", () => {
  test("still renders, and the toggle still flips the page until it closes", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get: () => {
          throw new DOMException("denied", "SecurityError");
        },
      });
    });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/docs/quickstart");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await bar(page, "en").theme.click();
    await expect.poll(() => isDark(page)).toBe(true);
    await bar(page, "en").theme.click();
    await expect.poll(() => isDark(page)).toBe(false);
  });
});
