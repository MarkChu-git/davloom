import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { CJK, COPY, PAGES, STORAGE, bar, htmlLang, pageAt, prefix, shownText } from "./site";

// The two languages: which one a first visit gets, how the visitor changes it, that the choice
// outlasts the visit, and that no page shows the other language's words.

const remember = (page: Page, value: string) =>
  page.addInitScript(({ key, language }) => localStorage.setItem(key, language), {
    key: STORAGE.language,
    language: value,
  });

const storedLanguage = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), STORAGE.language);

// Playwright's WebKit on Linux takes a Ctrl-click for the context menu's gesture, not a new tab.
const skipUnlessItOpensATab = (name: string, browserName: string) =>
  test.skip(name === "Ctrl-click" && browserName === "webkit", "WebKit does not open a tab");

test.describe("a first visit", () => {
  for (const locale of ["zh-CN", "zh", "zh-TW", "zh-HK", "zh-Hans-CN", "zh-Hant-HK"]) {
    test.describe(`from a browser in ${locale}`, () => {
      test.use({ locale });

      test("is taken to the Chinese page it asked for, with its query and fragment", async ({
        page,
      }) => {
        await page.goto("/");
        await expect(page).toHaveURL("/zh");
        await page.goto("/reference/get-keys?from=a");
        await expect(page).toHaveURL("/zh/reference/get-keys?from=a");
        expect(await htmlLang(page)).toBe("zh-CN");
      });

      test("keeps a fragment that names the same part of the Chinese page, and drops one that names none", async ({
        page,
      }) => {
        // A heading's anchor comes from its text, so the Chinese page names the heading otherwise.
        await page.goto("/docs/deployment/docker#behind-a-reverse-proxy");
        await expect(page).toHaveURL(/\/zh\/docs\/deployment\/docker#.+/);
        const anchor = decodeURIComponent(new URL(page.url()).hash.slice(1));
        expect(anchor).not.toBe("behind-a-reverse-proxy");
        await expect(page.locator(`[id="${anchor}"]`)).toHaveText("放在反向代理之后");
        await page.goto("/docs/deployment/docker#no-such-part");
        await expect(page).toHaveURL("/zh/docs/deployment/docker");
        await page.goto("/reference/get-keys?from=a#no-such-part");
        await expect(page).toHaveURL("/zh/reference/get-keys?from=a");
      });
    });
  }

  for (const locale of ["en-US", "en-GB", "fr-FR", "ja-JP", "es", "de-DE", "pt-BR", "ru"]) {
    test(`stays where it is for a browser in ${locale}`, async ({ browser }) => {
      const context = await browser.newContext({ locale });
      const page = await context.newPage();
      await page.goto("/docs/quickstart");
      await expect(page).toHaveURL("/docs/quickstart");
      expect(await htmlLang(page)).toBe("en");
      await page.goto("/zh/docs/quickstart");
      await expect(page).toHaveURL("/zh/docs/quickstart");
      expect(await htmlLang(page)).toBe("zh-CN");
      await context.close();
    });
  }

  test.describe("from a browser in Chinese", () => {
    test.use({ locale: "zh-CN" });

    test("is not sent anywhere from a Chinese page, and the redirect leaves no step to go back to", async ({
      page,
    }) => {
      await page.goto("/zh/docs");
      await expect(page).toHaveURL("/zh/docs");
      await page.goto("/docs");
      await expect(page).toHaveURL("/zh/docs");
      const back = await page.goBack();
      // The English address was replaced, not kept: going back leaves the site for the page before.
      expect(
        back === null || !back.url().endsWith("/docs") || back.url().endsWith("/zh/docs"),
      ).toBe(true);
    });

    test("is not redirected twice by a page that is already Chinese", async ({ page }) => {
      const requests: string[] = [];
      page.on("request", (request) => {
        if (request.isNavigationRequest()) requests.push(request.url());
      });
      await page.goto("/zh");
      await page.waitForTimeout(500);
      expect(requests.filter((url) => url.endsWith("/zh"))).toHaveLength(1);
    });

    test("is sent from a Chinese fragment to the English page's own, and from none to none", async ({
      page,
    }) => {
      await page.goto("/zh/docs/deployment/docker");
      const anchor = await page
        .getByRole("heading", { name: "放在反向代理之后" })
        .getAttribute("id");
      expect(anchor).not.toBeNull();
      await remember(page, "en");
      // A fresh document: a move to another fragment of the same page would not load it again.
      await page.goto("/robots.txt", { waitUntil: "load" });
      await page.goto(`/zh/docs/deployment/docker#${anchor}`);
      await expect(page).toHaveURL("/docs/deployment/docker#behind-a-reverse-proxy");
      await page.goto("/zh/docs/deployment/docker#no-such-part");
      await expect(page).toHaveURL("/docs/deployment/docker");
    });

    test("is not redirected from a page it has chosen to read in English", async ({ page }) => {
      await remember(page, "en");
      await page.goto("/docs/quickstart");
      await page.waitForTimeout(300);
      await expect(page).toHaveURL("/docs/quickstart");
    });
  });

  test.describe("from a browser in English", () => {
    test.use({ locale: "en-US" });

    test("goes to the Chinese page that the visitor chose once", async ({ page }) => {
      await remember(page, "zh-CN");
      await page.goto("/docs/quickstart");
      await expect(page).toHaveURL("/zh/docs/quickstart");
    });

    test("ignores a stored language the site does not have", async ({ page }) => {
      await remember(page, "fr");
      await page.goto("/docs/quickstart");
      await page.waitForTimeout(300);
      await expect(page).toHaveURL("/docs/quickstart");
    });
  });
});

test.describe("the switcher", () => {
  for (const site of [
    pageAt("en", "/"),
    pageAt("en", "/docs/deployment/docker"),
    pageAt("en", "/reference/post-keys"),
    pageAt("zh-CN", "/"),
    pageAt("zh-CN", "/docs/deployment/docker"),
    pageAt("zh-CN", "/reference/post-keys"),
  ]) {
    const other = site.locale === "en" ? "zh-CN" : "en";
    test(`offers both languages on ${site.path}, and moves to the same page in the other`, async ({
      page,
    }) => {
      await page.goto(site.path);
      await bar(page, site.locale).language.click();
      const items = page.getByRole("menuitem");
      await expect(items).toHaveText(["English", "简体中文"]);
      await expect(items.nth(0)).toHaveAttribute("href", site.base);
      await expect(items.nth(1)).toHaveAttribute(
        "href",
        `/zh${site.base === "/" ? "" : site.base}`,
      );
      await items.nth(other === "zh-CN" ? 1 : 0).click();
      await expect(page).toHaveURL(
        `${prefix(other)}${site.base === "/" ? (other === "zh-CN" ? "" : "/") : site.base}` || "/",
      );
      // The address changes first and the document's language right after it, as the route renders.
      await expect.poll(() => htmlLang(page)).toBe(other);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await storedLanguage(page)).toBe(other);
    });
  }

  // A click that opens the page in a new tab is the browser's, and the choice goes with it: the
  // new tab must not be sent back to the language the visitor had before.
  type Click = NonNullable<Parameters<Locator["click"]>[0]>;
  const NEW_TAB: readonly (readonly [name: string, click: Click])[] = [
    ["Ctrl-click", { modifiers: ["Control"] }],
    ["middle click", { button: "middle" }],
  ];

  for (const [name, click] of NEW_TAB) {
    test(`a ${name} on Chinese opens it in a new tab and keeps it, for a reader who chose English`, async ({
      page,
      browserName,
    }) => {
      skipUnlessItOpensATab(name, browserName);
      await remember(page, "en");
      await page.goto("/docs/quickstart");
      await bar(page, "en").language.click();
      const [tab] = await Promise.all([
        page.context().waitForEvent("page"),
        page.getByRole("menuitem", { name: "简体中文" }).click(click),
      ]);
      await tab.waitForLoadState("load");
      await tab.waitForTimeout(500);
      expect(new URL(tab.url()).pathname).toBe("/zh/docs/quickstart");
      expect(await tab.evaluate(() => document.documentElement.lang)).toBe("zh-CN");
      expect(await storedLanguage(tab)).toBe("zh-CN");
      await tab.reload();
      await tab.waitForTimeout(300);
      expect(new URL(tab.url()).pathname).toBe("/zh/docs/quickstart");
    });
  }

  test.describe("from a browser in Chinese", () => {
    test.use({ locale: "zh-CN" });

    for (const [name, click] of NEW_TAB) {
      test(`a ${name} on English opens it in a new tab and keeps it`, async ({
        page,
        browserName,
      }) => {
        skipUnlessItOpensATab(name, browserName);
        await page.goto("/docs/quickstart");
        await expect(page).toHaveURL("/zh/docs/quickstart");
        await bar(page, "zh-CN").language.click();
        const [tab] = await Promise.all([
          page.context().waitForEvent("page"),
          page.getByRole("menuitem", { name: "English" }).click(click),
        ]);
        await tab.waitForLoadState("load");
        await tab.waitForTimeout(500);
        expect(new URL(tab.url()).pathname).toBe("/docs/quickstart");
        expect(await storedLanguage(tab)).toBe("en");
      });
    }
  });

  test("marks the language in use", async ({ page }) => {
    await page.goto("/zh/docs");
    await bar(page, "zh-CN").language.click();
    const items = page.getByRole("menuitem");
    await expect(items.nth(1).locator("svg")).toHaveCount(1);
    await expect(items.nth(0).locator("svg")).toHaveCount(0);
  });

  test("keeps the section of the page in the address when it moves", async ({ page }) => {
    await page.goto("/docs/deployment/docker#behind-a-reverse-proxy");
    await bar(page, "en").language.click();
    await page.getByRole("menuitem", { name: "简体中文" }).click();
    // A heading's anchor comes from its text, so the address names the same heading in Chinese.
    await expect(page).toHaveURL(/\/zh\/docs\/deployment\/docker#.+/);
    const chinese = new URL(page.url()).hash.slice(1);
    expect(chinese).not.toBe("behind-a-reverse-proxy");
    await expect(page.locator(`[id="${decodeURIComponent(chinese)}"]`)).toHaveText(
      "放在反向代理之后",
    );
    await bar(page, "zh-CN").language.click();
    await page.getByRole("menuitem", { name: "English" }).click();
    await expect(page).toHaveURL("/docs/deployment/docker#behind-a-reverse-proxy");
  });

  test("is opened and used from the keyboard", async ({ page }) => {
    await page.goto("/docs");
    await bar(page, "en").language.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "English" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("menuitem", { name: "简体中文" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/zh/docs");
    await page.keyboard.press("Escape");
  });

  test("closes with Escape and gives the focus back to its button", async ({ page }) => {
    await page.goto("/docs");
    const button = bar(page, "en").language;
    await button.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(button).toBeFocused();
  });

  test.describe("a choice that outlasts the visit", () => {
    test.use({ locale: "zh-CN" });

    test("English, chosen on a Chinese browser, is kept for the next visit", async ({ page }) => {
      await page.goto("/");
      await expect(page).toHaveURL("/zh");
      await bar(page, "zh-CN").language.click();
      await page.getByRole("menuitem", { name: "English" }).click();
      await expect(page).toHaveURL("/");
      expect(await storedLanguage(page)).toBe("en");
      await page.goto("/docs/quickstart");
      await page.waitForTimeout(300);
      await expect(page).toHaveURL("/docs/quickstart");
      await page.reload();
      await expect(page).toHaveURL("/docs/quickstart");
      expect(await htmlLang(page)).toBe("en");
    });
  });

  test.describe("a visit in English", () => {
    test.use({ locale: "en-US" });

    test("Chinese, chosen once, is where the site opens next time", async ({ page }) => {
      await page.goto("/docs");
      await bar(page, "en").language.click();
      await page.getByRole("menuitem", { name: "简体中文" }).click();
      await expect(page).toHaveURL("/zh/docs");
      await page.goto("/docs/connect");
      await expect(page).toHaveURL("/zh/docs/connect");
    });
  });
});

test.describe("the words of each language", () => {
  for (const site of PAGES) {
    if (site.locale === "en") {
      test(`${site.path} has no Chinese`, async ({ page }) => {
        await page.goto(site.path);
        // The page about languages is about Chinese: it names the language and lists its terms.
        if (site.base !== "/docs/languages") expect(await shownText(page)).not.toMatch(CJK);
        expect(await page.title()).not.toMatch(CJK);
        expect(await page.locator('meta[name="description"]').getAttribute("content")).not.toMatch(
          CJK,
        );
      });
    } else {
      test(`${site.path} is Chinese: its title, description, heading and words`, async ({
        page,
      }) => {
        await page.goto(site.path);
        const text = await page.getByRole("main").innerText();
        expect(text.match(new RegExp(CJK.source, "gu"))?.length ?? 0).toBeGreaterThan(20);
        expect(await page.title()).toMatch(CJK);
        expect(await page.locator('meta[name="description"]').getAttribute("content")).toMatch(CJK);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(CJK);
        const chrome = COPY["zh-CN"];
        await expect(bar(page, "zh-CN").search).toHaveCount(1);
        await expect(bar(page, "zh-CN").theme).toHaveAttribute(
          "aria-label",
          chrome["theme.toggle"],
        );
      });
    }
  }
});
