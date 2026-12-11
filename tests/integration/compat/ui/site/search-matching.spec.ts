import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, GRAPH_BASE, LOCALES, bar, prefix, sidebarOf, withoutZh, type Locale } from "./site";

// How the search meets what a reader types that is not the page's words as written: a typo, another
// form of a word, the words of a Chinese phrase in another order. And how it shows what it found:
// each result under the name of its page, with the words it met marked. Every query is made from
// what the site shows (the sidebar, the headings of a page), so a page that changes changes the test.

const dialog = (page: Page, locale: Locale) =>
  page.getByRole("dialog", { name: COPY[locale]["search.dialog"] });
const input = (page: Page) => page.getByRole("combobox");
const results = (page: Page) => page.getByRole("option");

/** The pages of the documentation, as the sidebar of the first page of the documentation lists them. */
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
  return links.filter((link) => link.href.startsWith("/") && withoutZh(link.href) !== GRAPH_BASE);
};

/** A page of the sidebar that has headings below its title, with their text, read from the page. */
const pageWithHeadings = async (page: Page, locale: Locale) => {
  for (const target of await sidebarPages(page, locale)) {
    await page.goto(target.href);
    const headings = await page
      .locator(`h2[data-level="2"][id]`)
      .evaluateAll((nodes) => nodes.map((node) => (node.textContent ?? "").trim()));
    if (headings.length > 0) return { ...target, headings };
  }
  throw new Error(`no page of the ${locale} sidebar has a heading below its title`);
};

/** A word with its second and third letters swapped, as a hurried reader types it. */
const swapped = (word: string) => `${word[0]}${word[2]}${word[1]}${word.slice(3)}`;

const open = async (page: Page, locale: Locale, query: string) => {
  await bar(page, locale).search.click();
  await expect(dialog(page, locale)).toBeVisible();
  await input(page).fill(query);
};

test.describe("a typo", () => {
  test("still finds each page whose title has a word of five letters or more, marked", async ({
    page,
  }) => {
    const pages = await sidebarPages(page, "en");
    const typed = pages.flatMap((target) => {
      const word = target.name.split(/\s+/).find((candidate) => /^[a-z]{5,}$/i.test(candidate));
      return word === undefined ? [] : [{ ...target, word }];
    });
    expect(typed.length).toBeGreaterThan(2);
    // The sidebar was read on /docs; one dialog takes every query, as a reader retypes in it.
    await bar(page, "en").search.click();
    await expect(dialog(page, "en")).toBeVisible();
    for (const target of typed) {
      await input(page).fill("");
      await input(page).fill(swapped(target.word));
      const hit = results(page).filter({ hasText: target.name }).first();
      await expect(hit, `"${swapped(target.word)}" finds ${target.name}`).toBeVisible();
      await expect(hit.locator("mark").first()).toBeVisible();
    }
  });
});

test.describe("another form of a word", () => {
  test("finds a heading by a word of it with an s added", async ({ page }) => {
    const target = await pageWithHeadings(page, "en");
    const heading = target.headings.find((text) =>
      text.split(/\s+/).some((word) => /^[a-z]{4,}$/i.test(word) && !/s$/i.test(word)),
    );
    expect(heading, `a heading of ${target.href} with a word of four letters`).toBeDefined();
    if (heading === undefined) return;
    const word = heading.split(/\s+/).find((w) => /^[a-z]{4,}$/i.test(w) && !/s$/i.test(w)) ?? "";
    await open(page, "en", `${word.toLowerCase()}s`);
    await expect(results(page).filter({ hasText: heading }).first()).toBeVisible();
  });
});

test.describe("the results", () => {
  for (const locale of LOCALES) {
    test(`list a heading under the name of its page, in ${locale}`, async ({ page }) => {
      const target = await pageWithHeadings(page, locale);
      const [heading = ""] = target.headings;
      await open(page, locale, heading);
      const group = dialog(page, locale).getByRole("group", { name: target.name, exact: true });
      await expect(group).toBeVisible();
      const hit = group.getByRole("option").filter({ hasText: heading }).first();
      await expect(hit).toBeVisible();
      await expect(hit.locator("mark").first()).toBeVisible();
      await hit.click();
      await expect(dialog(page, locale)).toBeHidden();
      await expect(page).toHaveURL((url) => url.pathname === target.href && url.hash !== "");
    });
  }

  test("before a query, list the pages under the sections of the sidebar, with nothing marked", async ({
    page,
  }) => {
    await page.goto("/docs");
    await bar(page, "en").search.click();
    await expect(results(page).first()).toBeVisible();
    await expect(dialog(page, "en").locator("mark")).toHaveCount(0);
  });
});

test.describe("a Chinese phrase", () => {
  test("finds a heading by its words in another order", async ({ page }) => {
    const target = await pageWithHeadings(page, "zh-CN");
    // The words of each heading as the browser's own segmenter splits them; one of two words or more.
    const split = await page.evaluate((headings) => {
      const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
      return headings.map((text) =>
        [...segmenter.segment(text)].filter((part) => part.isWordLike).map((part) => part.segment),
      );
    }, target.headings);
    const at = split.findIndex(
      (words) => words.length >= 2 && words.every((word) => /\p{Script=Han}/u.test(word)),
    );
    expect(at, `a heading of ${target.href} made of Chinese words`).toBeGreaterThanOrEqual(0);
    const heading = target.headings[at] ?? "";
    const reversed = (split[at] ?? []).toReversed().join("");
    await open(page, "zh-CN", reversed);
    await expect(results(page).filter({ hasText: heading }).first()).toBeVisible();
  });
});
