import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, type Locale } from "./site";
import { operationMarkdown } from "../../../../../apps/site/src/api/markdown";
import { MAP_KEY, OPERATIONS, referencePath } from "../../../../../apps/site/src/api/spec";
import { typeScriptOf } from "../../../../../apps/site/src/api/typescript.testing";

// What a reader can do with an operation of the API besides reading it: copy the page as Markdown
// in its language, ask an assistant to read it, and copy the TypeScript type of its body and its
// answer. The rows of the menu load only when the reader comes to its button.

const SITE = "https://davloom.hanyang.app";

const byId = (id: string) => {
  const found = OPERATIONS.find((operation) => operation.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};

const WRITE = byId("postKeys");

const actions = (page: Page, locale: Locale) =>
  page.getByRole("group", { name: COPY[locale]["doc.actions"] });
const trigger = (page: Page, locale: Locale) =>
  actions(page, locale).getByRole("button", { name: COPY[locale]["doc.askAi"], exact: true });
const menu = (page: Page, locale: Locale) =>
  page.getByRole("dialog", { name: COPY[locale]["doc.askAi"], exact: true });

/** The menu rows' own chunk, by its address. */
const MENU_CHUNK = /\/assets\/PageActionLinks-[^/]*\.js$/;

/**
 * Counts the requests the page makes for the menu rows' chunk, from the moment each is issued:
 * the browser's own Resource Timing list records a fetch only once its answer has fully arrived,
 * which can be after the menu has opened.
 */
const countMenuChunks = (page: Page) => {
  const count = { requests: 0 };
  page.on("request", (request) => {
    if (MENU_CHUNK.test(new URL(request.url()).pathname)) count.requests += 1;
  });
  return count;
};

for (const locale of LOCALES) {
  test.describe(`the actions of an operation in ${locale}`, () => {
    test("open a menu of the two assistants, asked to read this page, on the first press", async ({
      page,
    }) => {
      const chunks = countMenuChunks(page);
      await page.goto(referencePath(WRITE, locale));
      await expect(trigger(page, locale)).toHaveAttribute("aria-expanded", "false");
      // Nothing has asked for the rows' code yet.
      expect(chunks.requests).toBe(0);
      // A tap or Enter does not point at the button first: the first press itself loads the rows.
      await trigger(page, locale).focus();
      await page.keyboard.press("Enter");
      await expect(menu(page, locale)).toBeVisible();
      await expect(trigger(page, locale)).toHaveAttribute("aria-expanded", "true");
      const links = menu(page, locale).getByRole("link");
      // No Markdown file of its own: the menu offers the assistants only. The popover opens at
      // once and its rows follow their code, which the press asked for once.
      await expect(links).toHaveCount(2);
      expect(chunks.requests).toBe(1);
      const prompt = `Read ${SITE}${referencePath(WRITE, locale)} so I can ask questions about it.`;
      await expect(
        menu(page, locale).getByRole("link", { name: COPY[locale]["doc.openClaude"] }),
      ).toHaveAttribute("href", `https://claude.ai/new?${new URLSearchParams({ q: prompt })}`);
      await expect(
        menu(page, locale).getByRole("link", { name: COPY[locale]["doc.openChatGPT"] }),
      ).toHaveAttribute(
        "href",
        `https://chatgpt.com/?${new URLSearchParams({ prompt, hints: "search" })}`,
      );
      // Closed with Escape, the focus back on its button, and opened again by a click.
      await page.keyboard.press("Escape");
      await expect(menu(page, locale)).toBeHidden();
      await expect(trigger(page, locale)).toBeFocused();
      await trigger(page, locale).click();
      await expect(menu(page, locale)).toBeVisible();
      await expect(links).toHaveCount(2);
      // The code that came on the first press serves every later one.
      expect(chunks.requests).toBe(1);
    });
  });
}

test.describe("when the menu's code fails to load once", () => {
  // The refused fetch below is the point of these tests, not a fault of the page: the browser
  // reports it as a failed request and logs it (Chromium's line names no address).
  test.use({
    expected: { ignore: [/PageActionLinks-/, /^console\.error: Failed to load resource/] },
  });

  for (const locale of LOCALES) {
    test(`the menu in ${locale} still leads somewhere, and loads in full on the next press`, async ({
      page,
    }) => {
      // The first fetch of the rows' chunk fails, as when a deploy replaced it or the network
      // dropped, once the menu has opened; the next one is let through.
      let refused = 0;
      const opened = Promise.withResolvers<void>();
      await page.route(MENU_CHUNK, async (route) => {
        if (refused === 0) {
          refused += 1;
          await opened.promise;
          await route.abort("failed");
        } else await route.continue();
      });
      await page.goto(referencePath(WRITE, locale));
      await trigger(page, locale).click();
      // The button works whatever the fetch does: the menu is open.
      await expect(menu(page, locale)).toBeVisible();
      await expect(trigger(page, locale)).toHaveAttribute("aria-expanded", "true");
      opened.resolve();
      // It says what happened and what to do, and offers the same addresses as plain links.
      await expect(menu(page, locale).getByText(COPY[locale]["doc.linksFailed"])).toBeVisible();
      const prompt = `Read ${SITE}${referencePath(WRITE, locale)} so I can ask questions about it.`;
      await expect(
        menu(page, locale).getByRole("link", { name: COPY[locale]["doc.openClaude"] }),
      ).toHaveAttribute("href", `https://claude.ai/new?${new URLSearchParams({ q: prompt })}`);
      await expect(menu(page, locale).getByRole("link")).toHaveCount(2);
      expect(refused).toBe(1);
      // Closed and pressed again: the code is fetched once more, and the full menu opens.
      await page.keyboard.press("Escape");
      await expect(menu(page, locale)).toBeHidden();
      await expect(trigger(page, locale)).toHaveAttribute("aria-expanded", "false");
      await trigger(page, locale).click();
      await expect(menu(page, locale)).toBeVisible();
      await expect(menu(page, locale).getByText(COPY[locale]["doc.linksFailed"])).toBeHidden();
      await expect(
        menu(page, locale).getByRole("link", { name: COPY[locale]["doc.openClaude"] }),
      ).toHaveAttribute("href", `https://claude.ai/new?${new URLSearchParams({ q: prompt })}`);
      await expect(menu(page, locale).getByRole("link")).toHaveCount(2);
    });
  }
});

test.describe("copying an operation", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read in Chromium");

  for (const locale of LOCALES) {
    test(`puts its Markdown in ${locale} on the clipboard`, async ({ page, context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(referencePath(WRITE, locale));
      await actions(page, locale)
        .getByRole("button", { name: COPY[locale]["doc.copyMarkdown"] })
        .click();
      await expect(
        actions(page, locale).getByRole("button", { name: COPY[locale]["doc.copied"] }),
      ).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        operationMarkdown(WRITE, locale),
      );
    });

    test(`puts the TypeScript types of its body and its answer in ${locale} on the clipboard`, async ({
      page,
      context,
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(referencePath(WRITE, locale));
      const answer = WRITE.responses.find((response) => response.status.startsWith("2"));
      const cases = [
        ["ref.copyBodyType", typeScriptOf(WRITE.body!.schema, "RequestBody", locale)],
        ["ref.copyResponseType", typeScriptOf(answer!.schema!, "ResponseBody", locale)],
      ] as const;
      for (const [label, code] of cases) {
        const button = page.getByRole("button", { name: COPY[locale][label] });
        await button.click();
        await expect(
          page.getByRole("button", { name: COPY[locale]["ref.typeCopied"] }),
        ).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
        // The button offers the copy again two seconds later.
        await expect(button).toBeVisible();
      }
    });
  }
});

test("lists the values of a map under the name any key has", async ({ page }) => {
  await page.goto(referencePath(byId("getBackends"), "en"));
  const row = page.locator('[id^="response-200-config-"]');
  await expect(row).toHaveCount(1);
  await expect(row.getByText(MAP_KEY, { exact: true })).toBeVisible();
  await expect(row).toContainText("string | boolean");
});
