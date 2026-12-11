import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { nav } from "../../../../../apps/site/src/content/nav";
import { axeViolations } from "../axe";
import { expect, test } from "./fixtures";
import { COPY, DIST, LOCALES, bar, pageAt, prefix, type Locale } from "./site";

// The page written in MDX ("Writing in MDX"): it is drawn by the same renderer and in the same
// frame as a Markdown page, its components work the way a reader uses them, and it takes part in
// everything a Markdown page does: the outline, the anchors, the pager, the page actions and its
// `.md` file, the search, both languages, and the audit.

const MDX = "/docs/writing/mdx";

/** What the page says in each language. */
const TEXT = {
  en: {
    title: "Writing in MDX",
    sections: ["Turn MDX on", "Components", "What to know"],
    ids: ["turn-mdx-on", "components", "what-to-know"],
    steps: ["Add the plugin", "Give the engine the pages", "Name an .mdx file in the navigation"],
    callout: "Most pages need only Markdown",
    tabs: ["Components", "Markdown"],
    cards: [
      ["The blocks in Markdown", "/docs/writing"],
      ["Files and code blocks", "/docs/writing/code"],
    ],
    question: "Is MDX safe to accept from anyone?",
    answer: "An MDX file is code",
    search: "curly brace",
    included: "This paragraph lives in its own file",
  },
  "zh-CN": {
    title: "用 MDX 编写",
    sections: ["启用 MDX", "组件", "注意事项"],
    ids: ["启用-mdx", "组件", "注意事项"],
    steps: ["添加插件", "把页面交给引擎", "在导航里填写 .mdx 文件"],
    callout: "大多数页面只需要 Markdown",
    tabs: ["组件", "Markdown"],
    cards: [
      ["用 Markdown 写的块", "/docs/writing"],
      ["文件和代码块", "/docs/writing/code"],
    ],
    question: "可以接收任何人提交的 MDX 吗？",
    answer: "MDX 文件就是代码",
    search: "花括号",
    included: "这段文字单独存放在",
  },
} as const satisfies Record<Locale, unknown>;

const path = (locale: Locale) => pageAt(locale, MDX).path;

/** The labels of the pages before and after the MDX page in the sidebar, in a language. */
const neighbours = (locale: Locale) => {
  const mdx = nav.pages.find((candidate) => `/docs/${candidate.slug}` === MDX);
  if (mdx === undefined) throw new Error(`the site has no page ${MDX}`);
  const { previous, next } = nav.neighbours(mdx);
  if (previous === undefined || next === undefined) throw new Error(`${MDX} has no neighbours`);
  return { previous: nav.pageText(previous, locale).label, next: nav.pageText(next, locale).label };
};
const main = (page: Page) => page.getByRole("main");
/** The page's sections: the headings of level 2 of its text, not that of the block of links. */
const sectionsOf = (page: Page, locale: Locale) =>
  main(page)
    .getByRole("heading", { level: 2 })
    .filter({ hasNotText: COPY[locale]["graph.pageLinks"] });

/** The tabs that show a callout and tabs written as components and as Markdown. */
const syntax = (page: Page, locale: Locale) => {
  const [components, markdown] = TEXT[locale].tabs;
  const list = main(page)
    .getByRole("tablist")
    .filter({ has: page.getByRole("tab", { name: components, exact: true }) })
    .first();
  return {
    components: list.getByRole("tab", { name: components, exact: true }),
    markdown: list.getByRole("tab", { name: markdown, exact: true }),
  };
};

for (const locale of LOCALES) {
  const words = TEXT[locale];

  test.describe(`the MDX page in ${locale}`, () => {
    test("has its title, its sections and its steps as headings, each with its anchor", async ({
      page,
    }) => {
      await page.goto(path(locale));
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(words.title);
      const sections = sectionsOf(page, locale);
      expect((await sections.allInnerTexts()).map((text) => text.trim())).toEqual(words.sections);
      for (const [index, id] of words.ids.entries()) {
        const heading = sections.nth(index);
        await expect(heading).toHaveAttribute("id", id);
        await expect(
          heading.getByRole("link", { name: COPY[locale]["doc.anchor"] }),
        ).toHaveAttribute("href", `#${id}`);
      }
      const steps = main(page).locator("ol").getByRole("heading", { level: 3 });
      expect((await steps.allInnerTexts()).map((text) => text.trim())).toEqual(words.steps);
      // The marks the build puts in the page's Markdown for its components are never shown.
      const text = await main(page).innerText();
      expect(text).not.toContain("davloommdx");
      expect(text).not.toContain(String.fromCodePoint(0x2064));
      // Nor are the tags of its components (a sample of code on the page shows a `<Callout>`).
      expect(text).not.toContain("<Steps>");
      expect(text).not.toContain("</Accordion>");
    });

    test("draws its callout, cards and file tree as a Markdown page draws them", async ({
      page,
    }) => {
      await page.goto(path(locale));
      await expect(main(page).getByText(words.callout)).toBeVisible();
      for (const [title, href] of words.cards) {
        // The first link of that name is the card's; the block under the page lists the page too.
        await expect(main(page).getByRole("link", { name: title }).first()).toHaveAttribute(
          "href",
          `${prefix(locale)}${href}`,
        );
      }
      const tree = main(page).getByRole("listitem").filter({ hasText: "writing-mdx.mdx" }).last();
      await expect(tree).toBeVisible();
    });

    test("shows the note it includes from another file, as the Markdown guide does", async ({
      page,
    }) => {
      await page.goto(path(locale));
      await expect(main(page).getByText(words.included).first()).toBeVisible();
      // Its Markdown file holds the note too, for a reader that takes the text.
      const markdown = readFileSync(resolve(DIST, `${path(locale).slice(1)}.md`), "utf8");
      expect(markdown).toContain(words.included);
      expect(markdown).not.toMatch(/^<include>/m);
    });

    test("switches its tabs by a click", async ({ page }) => {
      await page.goto(path(locale));
      const tabs = syntax(page, locale);
      await expect(tabs.components).toHaveAttribute("aria-selected", "true");
      await tabs.markdown.click();
      await expect(tabs.markdown).toHaveAttribute("aria-selected", "true");
      await expect(tabs.components).toHaveAttribute("aria-selected", "false");
      const panel = main(page).getByRole("tabpanel").filter({ hasText: ":::warning" });
      await expect(panel).toBeVisible();
    });

    test("opens a section of its accordion by a click and closes it again", async ({ page }) => {
      await page.goto(path(locale));
      const question = main(page).getByRole("button", { name: words.question });
      await expect(question).toHaveAttribute("aria-expanded", "false");
      await expect(main(page).getByText(words.answer)).toBeHidden();
      await question.click();
      await expect(question).toHaveAttribute("aria-expanded", "true");
      await expect(main(page).getByText(words.answer)).toBeVisible();
      await question.click();
      await expect(question).toHaveAttribute("aria-expanded", "false");
    });

    test("lists its sections in the outline, which takes the reader to one", async ({ page }) => {
      await page.goto(path(locale));
      const wide = (page.viewportSize()?.width ?? 0) >= 1180;
      const outline = wide
        ? page.getByRole("navigation", { name: COPY[locale]["doc.onThisPage"] })
        : page.locator(
            `[id="${await page
              .getByRole("button", { name: COPY[locale]["doc.onThisPage"] })
              .first()
              .getAttribute("aria-controls")}"]`,
          );
      if (!wide)
        await page.getByRole("button", { name: COPY[locale]["doc.onThisPage"] }).first().click();
      const link = outline.getByRole("link", { name: words.sections[2], exact: true });
      await expect(link).toHaveAttribute("href", `#${words.ids[2]}`);
      await link.click();
      await expect(page).toHaveURL(`${path(locale)}#${encodeURIComponent(words.ids[2])}`);
      await expect(page.locator(`[id="${words.ids[2]}"]`)).toBeInViewport();
    });

    test("has the pager, the page actions and the links under it of every page", async ({
      page,
      request,
    }) => {
      await page.goto(path(locale));
      const { previous, next } = neighbours(locale);
      for (const [direction, label] of [
        [COPY[locale]["pager.previous"], previous],
        [COPY[locale]["pager.next"], next],
      ] as const) {
        const link = page.getByRole("link", { name: new RegExp(`^${direction}`) });
        await expect(link).toHaveAttribute(
          "aria-label",
          new RegExp(`${label.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
        );
      }
      const actions = page.getByRole("group", { name: COPY[locale]["doc.actions"] });
      await expect(
        actions.getByRole("button", { name: COPY[locale]["doc.copyMarkdown"] }),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: COPY[locale]["doc.edit"] })).toHaveAttribute(
        "href",
        /writing-mdx\.mdx$/,
      );
      // The page's `.md` file is its MDX source as written, the components included.
      const markdown = await (await request.get(`${path(locale)}.md`)).text();
      expect(markdown).toBe(readFileSync(resolve(DIST, `.${path(locale)}.md`), "utf8"));
      expect(markdown.startsWith(`# ${words.title}\n`)).toBe(true);
      expect(markdown).toContain(`<Accordion title="${words.question}">`);
      expect(markdown).not.toContain("davloommdx");
    });

    test("is found by the search by a word of its text", async ({ page }) => {
      await page.goto(pageAt(locale, "/docs").path);
      await bar(page, locale).search.click();
      await page.getByRole("combobox").fill(words.search);
      const result = page.getByRole("option").filter({ hasText: words.title }).first();
      await expect(result).toBeVisible();
      await result.click();
      await expect(page).toHaveURL(new RegExp(`^[^#]*${path(locale)}(#.*)?$`));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(words.title);
    });

    test("leaves axe-core nothing to find, with a section open", async ({ page }) => {
      // Two audits of a long page, each as long as the one a11y.spec.ts runs on a page.
      test.slow();
      await page.goto(path(locale));
      await page.evaluate(() => document.fonts.ready);
      expect(await axeViolations(page)).toEqual([]);
      await main(page).getByRole("button", { name: words.question }).click();
      await syntax(page, locale).markdown.click();
      expect(await axeViolations(page)).toEqual([]);
    });
  });
}

test.describe("the MDX page without JavaScript", () => {
  // Without a script the browser refuses the module preloads the page lists, and says so.
  test.use({ javaScriptEnabled: false, expected: { ignore: [/^requestfailed: .* csp$/] } });

  for (const locale of LOCALES) {
    const words = TEXT[locale];
    test(`holds its whole text and its first tab, in ${locale}`, async ({ page }) => {
      await page.goto(path(locale), { waitUntil: "load" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(words.title);
      await expect(sectionsOf(page, locale)).toHaveCount(3);
      await expect(main(page).getByText(words.callout)).toBeVisible();
      await expect(syntax(page, locale).components).toHaveAttribute("aria-selected", "true");
      await expect(main(page).getByRole("button", { name: words.question })).toBeVisible();
      await expect(main(page).getByRole("link", { name: words.cards[0][0] }).first()).toBeVisible();
    });
  }
});
