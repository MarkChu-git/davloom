import { expect, test } from "./fixtures";
import { COPY, LOCALES, bar, pageAt, sidebarOf, type Locale } from "./site";
import { OPERATIONS, referencePath } from "../../../../../apps/site/src/api/spec";

// A page on paper: the bar, the sidebar, the lists of sections and the cards to the pages around
// it are left out, and what a reader opens by hand (accordions, tabs) prints open. The browser's
// print preview is the print media type, which the page follows as it does `beforeprint`.

/** The blocks of the guide "Writing the docs" whose text is hidden on screen until a click. */
const HIDDEN = {
  en: {
    tabs: ["Open Terminal.", "Open PowerShell."],
    answer: "No. It runs on Bun and on workerd.",
  },
  "zh-CN": {
    tabs: ["打开终端。", "打开 PowerShell。"],
    answer: "不需要。它运行在 Bun 和 workerd 上。",
  },
} as const satisfies Record<Locale, unknown>;

const GUIDE = "/docs/writing";
/** How the pager's card to the next page starts its name (the engine's `pager.next`). */
const NEXT = { en: /^Next/, "zh-CN": /^下一页/ } as const satisfies Record<Locale, RegExp>;

for (const locale of LOCALES) {
  test.describe(`a page printed in ${locale}`, () => {
    test("leaves out the bar, the sidebar and the pager, and prints every tab and section open", async ({
      page,
    }) => {
      await page.goto(pageAt(locale, GUIDE).path);
      const words = HIDDEN[locale];
      const main = page.getByRole("main");
      await expect(main.getByText(words.answer)).toBeHidden();
      await expect(main.getByText(words.tabs[1])).toHaveCount(0);
      await expect(main.getByRole("link", { name: NEXT[locale] })).toHaveCount(1);
      // The print styles leave the screen as it was: the bar and the pager keep their own layout.
      await expect(bar(page, locale).nav).toHaveCSS("display", "flex");
      const pager = main
        .locator(".astryx-grid")
        .filter({ has: page.getByRole("link", { name: NEXT[locale] }) })
        .last();
      await expect(pager).toHaveCSS("display", "grid");
      await page.emulateMedia({ media: "print" });
      await expect(bar(page, locale).nav).toBeHidden();
      await expect(sidebarOf(page, locale)).toBeHidden();
      // The guide's example prints its Markdown tab too, so the answer is there twice.
      await expect(main.getByText(words.answer).first()).toBeVisible();
      for (const line of words.tabs) await expect(main.getByText(line).first()).toBeVisible();
      await expect(main.getByRole("link", { name: NEXT[locale] })).toHaveCount(0);
      await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
      // Back on screen, the page is as it was: the accordion closed, the bar and the sidebar back.
      await page.emulateMedia({ media: "screen" });
      await expect(bar(page, locale).nav).toBeVisible();
      await expect(main.getByText(words.answer)).toBeHidden();
    });

    test("prints an operation's examples once, in its text", async ({ page }) => {
      const operation = OPERATIONS.find((candidate) => candidate.slug === "post-keys");
      expect(operation).toBeDefined();
      await page.goto(referencePath(operation!, locale));
      await page.emulateMedia({ media: "print" });
      // A code block's title is the example's name and its language, as "Example request — bash".
      const requests = page.getByText(COPY[locale]["ref.request"]);
      await expect(requests.locator("visible=true")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    test("prints the example request in the language the reader chose, and only that", async ({
      page,
    }) => {
      const operation = OPERATIONS.find((candidate) => candidate.slug === "post-keys");
      expect(operation).toBeDefined();
      await page.goto(referencePath(operation!, locale));
      await page.getByRole("tab", { name: "Python" }).locator("visible=true").click();
      await page.emulateMedia({ media: "print" });
      const main = page.getByRole("main");
      // Once the page has drawn itself for print, the chosen language prints under its name.
      await expect(main.getByText("Python", { exact: true }).locator("visible=true")).toHaveCount(
        1,
      );
      await expect(main.getByText("import requests").locator("visible=true")).toHaveCount(1);
      await expect(main.getByText(COPY[locale]["ref.request"]).locator("visible=true")).toHaveCount(
        1,
      );
      for (const other of ["curl -X POST", "await fetch(", "package main"]) {
        await expect(main.getByText(other).locator("visible=true")).toHaveCount(0);
      }
    });

    test("prints a long example whole, down to its last line", async ({ page }) => {
      const operation = OPERATIONS.find((candidate) => candidate.slug === "post-keys");
      expect(operation).toBeDefined();
      await page.goto(referencePath(operation!, locale));
      await page.getByRole("tab", { name: "Go" }).locator("visible=true").click();
      // The boxes around the Go example that cut its text off: on screen it scrolls in one.
      const last = "fmt.Println(res.Status, string(answer))";
      const clipped = () =>
        page.getByRole("main").evaluate((main, line) => {
          const boxes = [...main.querySelectorAll("*")].filter((element) => {
            const { overflowY } = getComputedStyle(element);
            return (
              (element.textContent ?? "").includes(line) &&
              ["auto", "scroll", "hidden"].includes(overflowY) &&
              element.scrollHeight > element.clientHeight + 1
            );
          });
          return boxes.length;
        }, last);
      await expect(page.getByText(last).first()).toBeVisible();
      expect(await clipped()).toBeGreaterThan(0);
      await page.emulateMedia({ media: "print" });
      await expect.poll(clipped).toBe(0);
    });
  });
}
