import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, pageAt, prefix, type Locale } from "./site";

// The blocks a page of the documentation is written with, as the guide "Writing the docs" shows
// them: callouts, cards, tabs, steps and accordions. Each is used the way a reader uses it, in
// both languages, and checked by what the reader sees and can do.

/** What the guide's examples say in each language. */
const TEXT = {
  en: {
    tip: "A GitHub alert becomes a callout here.",
    warningTitle: "Before you delete",
    warningBody: "A container takes Markdown inside it.",
    cards: [
      ["Setup guide", "Deploy Davloom and create your account.", "/docs/quickstart"],
      ["Connect your device", "Open it as a drive in Finder, Explorer or rclone.", "/docs/connect"],
    ],
    macOS: "Open Terminal.",
    windows: "Open PowerShell.",
    steps: [
      ["Install", "Run the installer."],
      ["Sign in", "Open the Dashboard."],
    ],
    free: ["Is it free?", "Yes, on the Workers Free plan."],
    node: "Does it need Node?",
  },
  "zh-CN": {
    tip: "GitHub 提示块在这里会变成提示框。",
    warningTitle: "删除之前",
    warningBody: "容器里可以写 Markdown。",
    cards: [
      ["部署指南", "部署 Davloom 并创建账户。", "/docs/quickstart"],
      ["连接你的设备", "把它当作网络磁盘接入 Finder、资源管理器或 rclone。", "/docs/connect"],
    ],
    macOS: "打开终端。",
    windows: "打开 PowerShell。",
    steps: [
      ["安装", "运行安装程序。"],
      ["登录", "打开控制台。"],
    ],
    free: ["免费吗？", "免费，运行在 Workers 免费套餐上。"],
    node: "需要 Node 吗？",
  },
} as const satisfies Record<Locale, unknown>;

const GUIDE = "/docs/writing";
/** The sections of the guide, in the order they are written, as the position of their heading. */
const SECTION = { callouts: 0, cards: 1, tabs: 2, steps: 3, accordions: 4 } as const;

/** The result of the example under a heading of the guide (its first panel, not the source). */
const example = (page: Page, section: keyof typeof SECTION): Locator =>
  page
    .getByRole("heading", { level: 2 })
    .nth(SECTION[section])
    .locator("xpath=following::*[@role='tabpanel'][1]");

const guide = (locale: Locale) => pageAt(locale, GUIDE).path;

for (const locale of LOCALES) {
  const words = TEXT[locale];
  test.describe(`the blocks of a page in ${locale}`, () => {
    test("a callout has the name of its kind, its text and the title it was given", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const callouts = example(page, "callouts");
      await expect(callouts).toContainText(COPY[locale]["callout.tip"]);
      await expect(callouts).toContainText(words.tip);
      // A `title` replaces the name of the kind, and the box holds Markdown.
      await expect(callouts).toContainText(words.warningTitle);
      await expect(callouts).not.toContainText(COPY[locale]["callout.warning"]);
      await expect(callouts.locator("strong")).toHaveText("Markdown");
      // What GitHub shows as plain lines is not left in the page.
      await expect(callouts).not.toContainText("[!TIP]");
      await expect(callouts).not.toContainText(":::");
    });

    test("a card leads to its page by a click on any part of it", async ({ page }) => {
      await page.goto(guide(locale));
      const cards = example(page, "cards");
      for (const [title, line, path] of words.cards) {
        const link = cards.getByRole("link", { name: title });
        await expect(link).toHaveAttribute("href", `${prefix(locale)}${path}`);
        await expect(cards).toContainText(line);
      }
      // The line under the title is part of the card, so a click on it goes there too.
      await cards.getByText(words.cards[1][1]).click();
      await expect(page).toHaveURL(`${prefix(locale)}${words.cards[1][2]}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    test("steps are an ordered list of headings, each with its text", async ({ page }) => {
      await page.goto(guide(locale));
      const steps = example(page, "steps").locator("ol");
      await expect(steps).toHaveCount(1);
      const items = steps.locator("> li");
      await expect(items).toHaveCount(2);
      for (const [index, [title, line]] of words.steps.entries()) {
        await expect(items.nth(index).getByRole("heading", { level: 3 })).toHaveText(title);
        await expect(items.nth(index)).toContainText(line);
      }
      // Numbered: the browser's own marker or the block's draws a number for each step.
      const numbers = await items.evaluateAll((list) =>
        list.map((item) => {
          const own = getComputedStyle(item).listStyleType;
          const before = getComputedStyle(item, "::before").content;
          return `${own}|${before}`;
        }),
      );
      expect(numbers.every((marker) => marker !== "none|none" && marker !== "none|normal")).toBe(
        true,
      );
    });

    test("an accordion opens and closes by a click, and by Enter and Space", async ({ page }) => {
      await page.goto(guide(locale));
      const group = example(page, "accordions");
      const [freeTitle, freeBody] = words.free;
      const free = group.getByRole("button", { name: freeTitle });
      const node = group.getByRole("button", { name: words.node });
      // The one written with `open` starts open, the other closed, and a closed one hides its text.
      await expect(free).toHaveAttribute("aria-expanded", "true");
      await expect(group.getByText(freeBody)).toBeVisible();
      await expect(node).toHaveAttribute("aria-expanded", "false");
      await free.click();
      await expect(free).toHaveAttribute("aria-expanded", "false");
      await expect(group.getByText(freeBody)).toBeHidden();
      await node.click();
      await expect(node).toHaveAttribute("aria-expanded", "true");
      for (const key of ["Enter", "Space"]) {
        await free.focus();
        await page.keyboard.press(key);
        await expect(free).toHaveAttribute("aria-expanded", "true");
        await expect(group.getByText(freeBody)).toBeVisible();
        await page.keyboard.press(key);
        await expect(free).toHaveAttribute("aria-expanded", "false");
      }
    });

    test("the example shows its result first and its Markdown on the other tab", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const first = page.getByRole("tab", { name: COPY[locale]["doc.example.preview"] }).first();
      const source = page.getByRole("tab", { name: COPY[locale]["doc.example.markdown"] }).first();
      await expect(first).toHaveAttribute("aria-selected", "true");
      await expect(source).toHaveAttribute("aria-selected", "false");
      await source.click();
      await expect(source).toHaveAttribute("aria-selected", "true");
      // The Markdown is what a writer copies: the alert and the container, as written.
      const panel = page.getByRole("tabpanel").filter({ hasText: "[!TIP]" }).first();
      await expect(panel).toBeVisible();
      await expect(panel).toContainText(":::warning");
      await first.click();
      await expect(example(page, "callouts")).toContainText(words.tip);
    });
  });
}

const shell = (page: Page, locale: Locale) => {
  const group = example(page, "tabs").getByRole("tablist").last();
  return {
    group,
    macOS: group.getByRole("tab", { name: "macOS" }),
    windows: group.getByRole("tab", { name: "Windows" }),
    panel: example(page, "tabs").getByRole("tabpanel").last(),
    words: TEXT[locale],
  };
};

test.describe("the tabs of a page", () => {
  const SHELL = "davloom.tabs.shell";

  for (const locale of LOCALES) {
    test(`open on the first, and show another by a click, in ${locale}`, async ({ page }) => {
      await page.goto(guide(locale));
      const tabs = shell(page, locale);
      await expect(tabs.macOS).toHaveAttribute("aria-selected", "true");
      await expect(tabs.panel).toContainText(TEXT[locale].macOS);
      await tabs.windows.click();
      await expect(tabs.windows).toHaveAttribute("aria-selected", "true");
      await expect(tabs.macOS).toHaveAttribute("aria-selected", "false");
      await expect(tabs.panel).toContainText(TEXT[locale].windows);
      await expect(tabs.panel).not.toContainText(TEXT[locale].macOS);
    });

    test(`keep the choice for the next visit to the page, in ${locale}`, async ({ page }) => {
      await page.goto(guide(locale));
      await shell(page, locale).windows.click();
      await expect
        .poll(() => page.evaluate((key) => localStorage.getItem(key), SHELL))
        .toBe("Windows");
      await page.reload();
      const tabs = shell(page, locale);
      await expect(tabs.windows).toHaveAttribute("aria-selected", "true");
      await expect(tabs.panel).toContainText(TEXT[locale].windows);
    });
  }

  test("keep the choice in the other language, where the group has the same name", async ({
    page,
  }) => {
    await page.goto(guide("en"));
    await shell(page, "en").windows.click();
    await page.goto(guide("zh-CN"));
    await expect(shell(page, "zh-CN").windows).toHaveAttribute("aria-selected", "true");
    await expect(shell(page, "zh-CN").panel).toContainText(TEXT["zh-CN"].windows);
  });

  test("are moved with the arrow keys", async ({ page }) => {
    await page.goto(guide("en"));
    const tabs = shell(page, "en");
    await tabs.macOS.focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.windows).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(tabs.windows).toHaveAttribute("aria-selected", "true");
    await expect(tabs.panel).toContainText(TEXT.en.windows);
    await page.keyboard.press("ArrowLeft");
    await expect(tabs.macOS).toBeFocused();
    await page.keyboard.press("Space");
    await expect(tabs.macOS).toHaveAttribute("aria-selected", "true");
  });

  test("follow a second tab of the same site that chose", async ({ page, context }) => {
    await page.goto(guide("en"));
    const other = await context.newPage();
    await other.goto(guide("en"));
    await shell(other, "en").windows.click();
    await expect(shell(page, "en").windows).toHaveAttribute("aria-selected", "true");
    await expect(shell(page, "en").panel).toContainText(TEXT.en.windows);
  });

  test("fall back to the first when the saved choice is no tab of the group", async ({ page }) => {
    await page.goto(guide("en"));
    await page.evaluate((key) => localStorage.setItem(key, "Amiga"), SHELL);
    await page.reload();
    await expect(shell(page, "en").macOS).toHaveAttribute("aria-selected", "true");
  });

  test("still work in a browser that keeps nothing", async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("denied", "SecurityError");
      };
    });
    await page.goto(guide("en"));
    const tabs = shell(page, "en");
    await tabs.windows.click();
    await expect(tabs.windows).toHaveAttribute("aria-selected", "true");
    await expect(tabs.panel).toContainText(TEXT.en.windows);
  });
});

test.describe("a file tree", () => {
  for (const locale of LOCALES) {
    test(`shows folders and files nested as they are written, in ${locale}`, async ({ page }) => {
      await page.goto(pageAt(locale, "/docs/writing/code").path);
      const tree = page
        .getByRole("heading", { level: 2 })
        .first()
        .locator("xpath=following::*[@role='tabpanel'][1]")
        .getByRole("list")
        .first();
      const items = tree.getByRole("listitem");
      await expect(items).toHaveCount(6);
      const names = (await items.allInnerTexts()).map((text) => text.split("\n")[0]?.trim());
      expect(names).toEqual(["apps", "api", "site", "packages", "core", "package.json"]);
      // A folder nests its items; a file has none.
      const nesting = await items.evaluateAll((list) =>
        list.map((item) => item.querySelectorAll(":scope > ul").length),
      );
      expect(nesting).toEqual([1, 0, 0, 1, 0, 0]);
      // The picture before a name tells a folder from a file, and is hidden from a screen reader.
      const icons = await items.evaluateAll((list) =>
        list.map((item) => {
          const svg = item.querySelector(":scope > span > svg");
          return `${svg?.getAttribute("aria-hidden")}:${svg?.querySelector("path")?.getAttribute("d")?.slice(0, 12)}`;
        }),
      );
      const [apps, api, site, packages, core, file] = icons;
      expect(new Set([apps, api, site, packages, core]).size).toBe(1);
      expect(file).not.toBe(apps);
      expect(apps?.startsWith("true:")).toBe(true);
    });

    test(`draws a files code block's box-drawing tree as the same tree, in ${locale}`, async ({
      page,
    }) => {
      await page.goto(pageAt(locale, "/docs/writing/code").path);
      // The second example of the section: its preview, the first panel of its tabs.
      const tree = page
        .getByRole("heading", { level: 2 })
        .first()
        .locator("xpath=following::*[@role='tabpanel'][2]")
        .getByRole("list")
        .first();
      const items = tree.getByRole("listitem");
      await expect(items).toHaveCount(7);
      const names = (await items.allInnerTexts()).map((text) => text.split("\n")[0]?.trim());
      expect(names).toEqual(["davloom", "apps", "api", "site", "packages", "core", "package.json"]);
      const nesting = await items.evaluateAll((list) =>
        list.map((item) => item.querySelectorAll(":scope > ul").length),
      );
      expect(nesting).toEqual([1, 1, 0, 0, 1, 0, 0]);
      await expect(tree).not.toContainText("├");
    });
  }
});

test.describe("the list of sections a page holds inside its text", () => {
  for (const locale of LOCALES) {
    test(`opens and closes, and a link in it goes to its heading, in ${locale}`, async ({
      page,
    }) => {
      await page.goto(pageAt(locale, "/docs/writing/diagrams").path);
      // On a narrow window the page's own folded list comes first; this one is the last.
      const fold = page.getByRole("button", { name: COPY[locale]["doc.onThisPage"] }).last();
      await expect(fold).toHaveAttribute("aria-expanded", "true");
      const panel = page.locator(`[id="${await fold.getAttribute("aria-controls")}"]`);
      const links = panel.getByRole("link");
      // One for each section of the guide: diagrams, Mermaid diagrams, math and this list itself.
      await expect(links).toHaveCount(4);
      await fold.click();
      await expect(fold).toHaveAttribute("aria-expanded", "false");
      await expect(links.first()).toBeHidden();
      await fold.click();
      await expect(links.first()).toBeVisible();
      await links.nth(1).click();
      const id = decodeURIComponent(new URL(page.url()).hash.slice(1));
      await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
    });
  }
});

/** What the guide's sections on headings, includes and frontmatter say in each language. */
const AUTHORING = {
  en: {
    warnTitle: "Pages moved from Fumadocs",
    warnBody: "Keep their callouts as they are.",
    ownAnchor: "A heading with an anchor of its own",
    hidden: "a-heading-left-out-of-the-list-of-sections",
    note: "This paragraph lives in its own file",
    title: "Files and code blocks",
    description: "A file tree shows the layout of a project",
  },
  "zh-CN": {
    warnTitle: "从 Fumadocs 搬过来的页面",
    warnBody: "提示块原样保留即可。",
    ownAnchor: "自己指定锚点的标题",
    hidden: "不出现在章节列表里的标题",
    note: "这段文字单独存放在",
    title: "文件和代码块",
    description: "文件树展示项目的目录结构",
  },
} as const satisfies Record<Locale, unknown>;

/** The links to a heading that are not the heading's own link: those of the lists of sections. */
const listLinks = (page: Page, id: string) =>
  page.locator(`a[href="#${encodeURIComponent(id)}"]:not(:is(h1, h2, h3, h4, h5, h6) a)`);

for (const locale of LOCALES) {
  const words = AUTHORING[locale];
  test.describe(`what a writer adds to a page in ${locale}`, () => {
    test("a callout named as Fumadocs names it takes its title from the brackets", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const callout = page
        .getByRole("tabpanel")
        .filter({ hasText: words.warnBody, hasNotText: ":::warn" })
        .first();
      await expect(callout).toContainText(words.warnTitle);
      await expect(callout).not.toContainText(COPY[locale]["callout.warning"]);
    });

    test("a heading keeps the anchor written after it, and [!toc] keeps one out of the list of sections", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const own = page.getByRole("heading", { level: 3, name: words.ownAnchor });
      await expect(own).toHaveAttribute("id", "own-anchor");
      // The marks are read, not shown.
      await expect(own).not.toContainText("[#own-anchor]");
      const hidden = page.locator(`[id="${words.hidden}"]`);
      await expect(hidden).toHaveCount(1);
      await expect(hidden).not.toContainText("[!toc]");
      expect(await listLinks(page, "own-anchor").count()).toBeGreaterThan(0);
      await expect(listLinks(page, words.hidden)).toHaveCount(0);
      await page.goto(`${guide(locale)}#own-anchor`);
      await expect(own).toBeInViewport();
    });

    test("a page shows the text and the code it includes from other files", async ({ page }) => {
      await page.goto(guide(locale));
      await expect(page.getByText(words.note).first()).toBeVisible();
      const setup = page
        .locator("pre")
        .filter({ hasText: "bun install --frozen-lockfile" })
        .locator("xpath=..")
        .first();
      await expect(setup).toContainText("setup.sh");
      await expect(setup).toContainText("bun run check");
      // Only the region: not the comment above it, nor its markers.
      await expect(setup).not.toContainText("region");
      await expect(setup).not.toContainText("The commands that set up");
    });

    test("a page that starts with frontmatter shows its title and description, not the block", async ({
      page,
    }) => {
      await page.goto(pageAt(locale, "/docs/writing/code").path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(words.title);
      await expect(page.getByText(words.description).first()).toBeVisible();
      const text = await page.getByRole("main").innerText();
      expect(text).not.toContain("title: ");
      expect(text).not.toContain("description: ");
    });
  });
}
