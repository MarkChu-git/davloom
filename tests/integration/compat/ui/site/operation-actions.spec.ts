import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, type Locale } from "./site";
import { operationMarkdown } from "../../../../../apps/site/src/api/markdown";
import { MAP_KEY, OPERATIONS, referencePath } from "../../../../../apps/site/src/api/spec";
import { typeScriptOf } from "../../../../../apps/site/src/api/typescript";

// What a reader can do with an operation of the API besides reading it: copy the page as Markdown
// in its language, ask an assistant to read it, and copy the TypeScript type of its body and its
// answer. The menu's code loads only when the reader comes to its button.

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
  actions(page, locale).getByRole("button", { name: COPY[locale]["doc.openIn"] });
const menu = (page: Page, locale: Locale) =>
  page.getByRole("dialog", { name: COPY[locale]["doc.openIn"] });

/** The scripts the page has fetched whose name is the menu's own chunk. */
const menuChunks = (page: Page) =>
  page.evaluate(
    () =>
      performance
        .getEntriesByType("resource")
        .filter((entry) => /\/PageActionsMenu-[^/]*\.js$/.test(entry.name)).length,
  );

for (const locale of LOCALES) {
  test.describe(`the actions of an operation in ${locale}`, () => {
    test("open a menu of the two assistants, asked to read this page, on the first press", async ({
      page,
    }) => {
      await page.goto(referencePath(WRITE, locale));
      await expect(trigger(page, locale)).toHaveAttribute("aria-expanded", "false");
      expect(await menuChunks(page)).toBe(0);
      // A tap or Enter does not point at the button first: the first press itself loads the menu.
      await trigger(page, locale).focus();
      await page.keyboard.press("Enter");
      await expect(menu(page, locale)).toBeVisible();
      await expect(trigger(page, locale)).toHaveAttribute("aria-expanded", "true");
      expect(await menuChunks(page)).toBe(1);
      const links = menu(page, locale).getByRole("link");
      // No Markdown file of its own: the menu offers the assistants only.
      await expect(links).toHaveCount(2);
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
    });
  });
}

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
