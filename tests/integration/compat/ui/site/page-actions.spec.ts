import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { DIST, COPY, PAGES as BUILT, pageAt, type Locale, type SitePage } from "./site";
import { expect, test } from "./fixtures";

// The page actions above a page of the documentation: copy it as Markdown, and the popover "Ask AI
// or view source" with its three links. Each link is used the ways a reader uses a link (a mouse
// click, Enter on the focused link, and a tap), and the spec checks what happens next: where the
// browser was sent, that the popover closes, and that the click that did it was the browser's own.

const SITE = "https://davloom.hanyang.app";

/** The pages the actions are tried on: a page in each language, and one with a deeper address. */
const PAGES: readonly SitePage[] = [
  pageAt("en", "/docs/quickstart"),
  pageAt("zh-CN", "/docs/quickstart"),
  pageAt("en", "/docs/deployment/docker"),
];

type Item = "view" | "claude" | "chatgpt";
const ITEMS: readonly Item[] = ["view", "claude", "chatgpt"];
const NAME: Record<Item, "doc.viewMarkdown" | "doc.openClaude" | "doc.openChatGPT"> = {
  view: "doc.viewMarkdown",
  claude: "doc.openClaude",
  chatgpt: "doc.openChatGPT",
};

/** What the page asks an assistant: the Markdown file's address on the website, as a sentence. */
const prompt = (page: SitePage) => `Read ${SITE}${page.path}.md so I can ask questions about it.`;

/**
 * The address each item opens, written out here and not read from the code. ChatGPT takes the
 * prompt in `prompt`: it redirects `q` to it, and a reader who is not signed in can lose the text
 * on the way (Fumadocs changed its link in the same way, fumadocs 19955f37).
 */
const target = (item: Item, page: SitePage): string => {
  if (item === "claude") return `https://claude.ai/new?${new URLSearchParams({ q: prompt(page) })}`;
  if (item === "chatgpt") {
    return `https://chatgpt.com/?${new URLSearchParams({ prompt: prompt(page), hints: "search" })}`;
  }
  return `${page.path}.md`;
};

const markdownOnDisk = (page: SitePage) => readFileSync(resolve(DIST, `.${page.path}.md`), "utf8");

const actions = (page: Page, locale: Locale) =>
  page.getByRole("group", { name: COPY[locale]["doc.actions"] });
/** The menu's name: a page with a Markdown file offers it and the assistants, a page without one only the assistants. */
type MenuName = "doc.openIn" | "doc.askAi";
const trigger = (page: Page, locale: Locale, name: MenuName = "doc.openIn") =>
  actions(page, locale).getByRole("button", { name: COPY[locale][name], exact: true });
const menu = (page: Page, locale: Locale = "en", name: MenuName = "doc.openIn") =>
  page.getByRole("dialog", { name: COPY[locale][name], exact: true });
const row = (page: Page, locale: Locale, item: Item, name: MenuName = "doc.openIn") =>
  menu(page, locale, name).getByRole("link", { name: COPY[locale][NAME[item]] });

/** Opens the menu the way the activation does: with the keyboard, or a click, or a tap. */
const openMenu = async (
  page: Page,
  locale: Locale,
  how: "mouse" | "keyboard" | "touch",
  name: MenuName = "doc.openIn",
) => {
  const button = trigger(page, locale, name);
  if (how === "keyboard") {
    await button.focus();
    await page.keyboard.press("Enter");
  } else if (how === "touch") {
    await button.tap();
  } else {
    await button.click();
  }
  await expect(menu(page, locale, name)).toBeVisible();
  // The popover grows out of its button, and a press that starts on a link while it still moves
  // can end on something else, which a browser does not take for a click on the link. A reader
  // sees it open before pressing; the test waits for the same.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
};

/** Moves the focus to a link with the Tab key, as a reader of a list of links does. */
const focusRow = async (page: Page, locale: Locale, item: Item) => {
  const wanted = row(page, locale, item);
  for (let step = 0; step < ITEMS.length + 1; step++) {
    if (await wanted.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(wanted).toBeFocused();
};

test.describe("the menu of page actions", () => {
  for (const page of PAGES) {
    test(`lists the three actions as links, with the address each opens, in ${page.locale} on ${page.path}`, async ({
      page: browser,
    }) => {
      await browser.goto(page.path);
      await openMenu(browser, page.locale, "mouse");
      await expect(menu(browser, page.locale).getByRole("link")).toHaveCount(3);
      for (const item of ITEMS) {
        const link = row(browser, page.locale, item);
        await expect(link).toHaveAttribute("href", target(item, page));
        // Every item opens in a tab of its own, and the page it opens gets no handle on this one.
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", /\bnoopener\b/);
        await expect(link).toHaveAttribute("rel", /\bnoreferrer\b/);
      }
    });
  }

  test("asks ChatGPT with the exact address that its search accepts", async ({ page }) => {
    await page.goto("/docs/quickstart");
    await openMenu(page, "en", "mouse");
    await expect(row(page, "en", "chatgpt")).toHaveAttribute(
      "href",
      "https://chatgpt.com/?prompt=Read+https%3A%2F%2Fdavloom.hanyang.app%2Fdocs%2Fquickstart.md+so+I+can+ask+questions+about+it.&hints=search",
    );
    await expect(row(page, "en", "claude")).toHaveAttribute(
      "href",
      "https://claude.ai/new?q=Read+https%3A%2F%2Fdavloom.hanyang.app%2Fdocs%2Fquickstart.md+so+I+can+ask+questions+about+it.",
    );
  });

  test("opens on a click and on the keyboard, and closes on Escape with the focus back on its button", async ({
    page,
  }) => {
    await page.goto("/docs/quickstart");
    await expect(menu(page)).toBeHidden();
    await expect(trigger(page, "en")).toHaveAttribute("aria-expanded", "false");
    for (const how of ["mouse", "keyboard"] as const) {
      await openMenu(page, "en", how);
      await expect(trigger(page, "en")).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(menu(page)).toBeHidden();
      await expect(trigger(page, "en")).toBeFocused();
      await expect(trigger(page, "en")).toHaveAttribute("aria-expanded", "false");
    }
  });

  test("closes on a click outside it without going anywhere", async ({ page }) => {
    await page.goto("/docs/quickstart");
    await openMenu(page, "en", "mouse");
    // The edge of the window beside the page, which the menu on a phone does not cover.
    const size = page.viewportSize();
    await page.mouse.click(2, (size?.height ?? 600) / 2);
    await expect(menu(page)).toBeHidden();
    await expect(page).toHaveURL("/docs/quickstart");
  });

  test("has the same three rows in a second opening", async ({ page }) => {
    await page.goto("/docs/quickstart");
    for (const _ of [1, 2]) {
      await openMenu(page, "en", "mouse");
      await expect(menu(page).getByRole("link")).toHaveCount(3);
      await page.keyboard.press("Escape");
      await expect(menu(page)).toBeHidden();
    }
  });

  // A browser may refuse a new tab for a click that the page made up (a popup blocker does, and
  // Playwright's browsers never show one). So the click that opens each link must be the user's
  // own, and be the only one: no click made up by the page, which would be trusted by no browser.
  for (const item of ITEMS) {
    test(`opens "${item}" by one click of the browser's own, which nothing cancels`, async ({
      page,
      context,
    }) => {
      await page.goto("/docs/quickstart");
      await page.evaluate(() => {
        const seen: { trusted: boolean; cancelled: boolean; target: string }[] = [];
        Object.assign(window, { seenClicks: seen });
        window.addEventListener("click", (event) => {
          const anchor = event.target instanceof Element ? event.target.closest("a") : null;
          if (anchor?.target !== "_blank") return;
          // Read after the handlers of the page have run: what they did with the event shows here.
          queueMicrotask(() =>
            seen.push({
              trusted: event.isTrusted,
              cancelled: event.defaultPrevented,
              target: anchor.href,
            }),
          );
        });
      });
      await openMenu(page, "en", "mouse");
      const opened = context.waitForEvent("page");
      await row(page, "en", item).click();
      await opened;
      const seen: { trusted: boolean; cancelled: boolean }[] = await page.evaluate(() =>
        Reflect.get(window, "seenClicks"),
      );
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ trusted: true, cancelled: false });
    });
  }
});

/** The address a new tab is asked for: another site's as it is, this site's on the test server. */
const asked = (item: Item, page: SitePage, base: string) =>
  item === "view" ? `${base}${page.path}.md` : target(item, page);

/**
 * What the new tab shows: an assistant's address is answered by the test, so the request is what
 * counts; the Markdown file is this site's own, so the tab must show the page's text and not the
 * site's page for an address that does not exist.
 */
const expectTabOf = async (
  opened: Page,
  item: Item,
  pageUnderTest: SitePage,
  base: string,
  external: string[],
) => {
  const expected = asked(item, pageUnderTest, base);
  await expect.poll(() => opened.url()).toBe(expected);
  if (item === "view") {
    await expect(opened.locator("body")).toContainText(
      markdownOnDisk(pageUnderTest).split("\n")[0] ?? "",
    );
    expect(await opened.evaluate(() => document.contentType)).toBe("text/plain");
    expect(await opened.evaluate(() => document.body.innerText)).not.toMatch(/404/);
  } else {
    // The browser asked the assistant's site for exactly that address.
    expect(external).toContain(expected);
  }
};

test.describe("an item of the menu", () => {
  for (const pageUnderTest of PAGES) {
    for (const item of ITEMS) {
      for (const how of ["mouse", "enter"] as const) {
        test(`opens in a new tab by ${how} on "${COPY[pageUnderTest.locale][NAME[item]]}" for ${pageUnderTest.locale} ${pageUnderTest.path}`, async ({
          page,
          context,
          external,
          baseURL,
        }) => {
          const locale = pageUnderTest.locale;
          await page.goto(pageUnderTest.path);
          await openMenu(page, locale, how === "mouse" ? "mouse" : "keyboard");
          const [opened] = await Promise.all([
            context.waitForEvent("page"),
            (async () => {
              if (how === "mouse") return row(page, locale, item).click();
              await focusRow(page, locale, item);
              return page.keyboard.press("Enter");
            })(),
          ]);
          await expectTabOf(opened, item, pageUnderTest, new URL(baseURL ?? "").origin, external);
          // This page stayed where it was, and its menu is closed.
          await expect(page).toHaveURL(pageUnderTest.path);
          await expect(menu(page, locale)).toBeHidden();
        });
      }
    }
  }
});

test.describe("an item of the menu, on a touch screen", () => {
  test.use({ hasTouch: true });
  for (const pageUnderTest of PAGES.slice(0, 2)) {
    for (const item of ITEMS) {
      test(`opens in a new tab by a tap on "${COPY[pageUnderTest.locale][NAME[item]]}" for ${pageUnderTest.locale}`, async ({
        page,
        context,
        external,
        baseURL,
      }) => {
        const locale = pageUnderTest.locale;
        await page.goto(pageUnderTest.path);
        await openMenu(page, locale, "touch");
        const [opened] = await Promise.all([
          context.waitForEvent("page"),
          row(page, locale, item).tap(),
        ]);
        await expectTabOf(opened, item, pageUnderTest, new URL(baseURL ?? "").origin, external);
        await expect(page).toHaveURL(pageUnderTest.path);
        await expect(menu(page, locale)).toBeHidden();
      });
    }
  }
});

test.describe("the Markdown file", () => {
  for (const pageUnderTest of PAGES) {
    test(`is served as text with the Markdown of the page for ${pageUnderTest.locale} ${pageUnderTest.path}`, async ({
      request,
    }) => {
      const response = await request.get(`${pageUnderTest.path}.md`);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toMatch(/^text\/plain\b/);
      const body = await response.text();
      expect(body).toBe(markdownOnDisk(pageUnderTest));
      // The title of the page is its first line, in the page's language.
      expect(body).toMatch(/^# \S/);
    });
  }
});

test.describe("the Markdown file of every page", () => {
  const DOCS = BUILT.filter((entry) => entry.kind === "docs");

  test("is served for the documentation: it has at least twenty pages, in two languages", () => {
    expect(DOCS.length).toBeGreaterThanOrEqual(20);
  });

  for (const entry of DOCS) {
    test(`is served for ${entry.path} in ${entry.locale} as the text the page is made from`, async ({
      request,
    }) => {
      const response = await request.get(`${entry.path}.md`);
      expect(response.status(), entry.path).toBe(200);
      expect(response.headers()["content-type"], entry.path).toMatch(/^text\/plain\b/);
      const body = await response.text();
      expect(body, entry.path).toBe(markdownOnDisk(entry));
      expect(body, entry.path).toMatch(/^# \S/);
    });
  }

  test("is not offered by a page that has none: an operation's menu has no Markdown file, and its button says so", async ({
    page,
  }) => {
    const endpoints = BUILT.filter((candidate) => candidate.kind === "endpoint");
    for (const locale of ["en", "zh-CN"] as const) {
      const entry = endpoints.find((candidate) => candidate.locale === locale);
      expect(entry, `an endpoint page in ${locale}`).toBeDefined();
      if (entry === undefined) continue;
      await page.goto(entry.path);
      // The button promises only what the menu holds: the assistants, not a source to view.
      await expect(trigger(page, locale)).toHaveCount(0);
      await openMenu(page, locale, "mouse", "doc.askAi");
      await expect(row(page, locale, "view", "doc.askAi")).toHaveCount(0);
      await expect(menu(page, locale, "doc.askAi").getByRole("link")).toHaveCount(2);
    }
  });
});

/** The text that a copy leaves on the clipboard, in browsers that let a test read it. */
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

test.describe("copying the page as Markdown", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read in Chromium");

  for (const pageUnderTest of PAGES) {
    test(`puts the Markdown of the page on the clipboard and says so, for ${pageUnderTest.locale} ${pageUnderTest.path}`, async ({
      page,
      context,
    }) => {
      const locale = pageUnderTest.locale;
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(pageUnderTest.path);
      const button = actions(page, locale).getByRole("button", {
        name: COPY[locale]["doc.copyMarkdown"],
      });
      await button.click();
      expect(await clipboard(page)).toBe(markdownOnDisk(pageUnderTest));
      await expect(
        actions(page, locale).getByRole("button", { name: COPY[locale]["doc.copied"] }),
      ).toBeVisible();
      // And it goes back to offering the copy.
      await expect(button).toBeVisible();
    });
  }

  test("copies by the keyboard as well", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/docs/quickstart");
    const button: Locator = actions(page, "en").getByRole("button", {
      name: COPY.en["doc.copyMarkdown"],
    });
    await button.focus();
    await page.keyboard.press("Enter");
    expect(await clipboard(page)).toBe(markdownOnDisk(pageAt("en", "/docs/quickstart")));
  });
});
