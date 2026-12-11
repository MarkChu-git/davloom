import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, pageAt, type Locale } from "./site";

// The code blocks of a page, as the guide "Files and code blocks" shows them: a title, line
// numbers, marked lines, a diff, tabs that share one set, and the command of a package manager
// that follows the one the reader uses. Each is seen and used by a reader, in both languages.

const GUIDE = "/docs/writing/code";
const guide = (locale: Locale) => pageAt(locale, GUIDE).path;

/** The whole block (its bar and its code) whose code holds the text. */
const block = (page: Page, code: string): Locator =>
  page.locator("pre").filter({ hasText: code }).locator("xpath=..").first();

/** The set of tabs that holds the package managers. */
const managers = (page: Page) =>
  page
    .getByRole("tablist")
    .filter({ has: page.getByRole("tab", { name: "pnpm" }) })
    .first();

/** The text on the clipboard, in browsers that let a test read it. */
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

const lineNumber = (line: Locator) =>
  line.evaluate((element) => getComputedStyle(element, "::before").content);
const background = (line: Locator) => line.evaluate((e) => getComputedStyle(e).backgroundColor);

/** The names of the tabs of a set, in order: the tab's own value, since its label is drawn twice. */
const tabNames = (tabs: Locator) =>
  tabs.evaluateAll((list) => list.map((tab) => tab.getAttribute("data-tab-value")));

/** The red, green and blue of a computed color, which may be written `rgb()` or `color(srgb)`. */
const channels = (color: string): [number, number, number] => {
  const numbers = color.match(/[\d.]+/g)?.map(Number) ?? [];
  const scale = color.startsWith("color(") ? 255 : 1;
  return [(numbers[0] ?? 0) * scale, (numbers[1] ?? 0) * scale, (numbers[2] ?? 0) * scale];
};

for (const locale of LOCALES) {
  test.describe(`the code blocks of a page in ${locale}`, () => {
    test("a block has its title above the code, and one without a title its language", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const titled = block(page, "Hello, ${name}");
      await expect(titled).toContainText("greeting.ts");
      await expect(titled.getByRole("button", { name: COPY[locale]["code.copy"] })).toBeVisible();
      await expect(block(page, "brew install rclone")).toContainText("Bash");
      // The text of the code itself is not mixed with the title.
      await expect(titled.locator("pre code")).not.toContainText("greeting.ts");
    });

    test("line numbers show on the block that asks for them and on no other", async ({ page }) => {
      await page.goto(guide(locale));
      const numbered = block(page, "Hello, ${name}").locator("[data-line]");
      await expect(numbered).toHaveCount(2);
      expect(await lineNumber(numbered.nth(0))).toBe('"1"');
      expect(await lineNumber(numbered.nth(1))).toBe('"2"');
      const plain = block(page, "brew install rclone").locator("[data-line]");
      expect(await lineNumber(plain.first())).toMatch(/^(none|normal)$/);
    });

    test("a marked line stands out from the lines around it", async ({ page }) => {
      await page.goto(guide(locale));
      const lines = block(page, "Hello, ${name}").locator("[data-line]");
      const [first, second] = [await background(lines.nth(0)), await background(lines.nth(1))];
      expect(first).toBe("rgba(0, 0, 0, 0)");
      expect(second).not.toBe(first);
    });

    test("a diff marks the removed line in red and the added one in green, with their signs", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const diff = block(page, 'const name = "Loom"');
      const removed = diff.locator('[data-diff="removed"]');
      const added = diff.locator('[data-diff="added"]');
      await expect(removed).toHaveCount(1);
      await expect(added).toHaveCount(1);
      await expect(removed.locator("[data-diff-marker]")).toHaveText("-");
      await expect(added.locator("[data-diff-marker]")).toHaveText("+");
      await expect(removed).toContainText('const name = "Davloom";');
      await expect(added).toContainText('const name = "Loom";');
      const [r1, , b1] = channels(await background(removed));
      const [r2, g2, b2] = channels(await background(added));
      const [, g1] = channels(await background(removed));
      expect(r1, "removed is reddish").toBeGreaterThan(g1);
      expect(r1).toBeGreaterThan(b1 - 1);
      expect(g2, "added is greenish").toBeGreaterThan(r2);
      expect(g2).toBeGreaterThan(b2 - 1);
    });

    test("blocks that each name a tab share one set of tabs", async ({ page }) => {
      await page.goto(guide(locale));
      const set = page
        .getByRole("tablist")
        .filter({ has: page.getByRole("tab", { name: "Debian" }) });
      expect(await tabNames(set.getByRole("tab"))).toEqual(["macOS", "Debian"]);
      const macOS = set.getByRole("tab", { name: "macOS" });
      const debian = set.getByRole("tab", { name: "Debian" });
      await expect(macOS).toHaveAttribute("aria-selected", "true");
      await expect(page.getByText("brew install rclone")).toBeVisible();
      await expect(page.getByText("sudo apt install rclone")).toBeHidden();
      await debian.click();
      await expect(debian).toHaveAttribute("aria-selected", "true");
      await expect(page.getByText("sudo apt install rclone")).toBeVisible();
      await expect(page.getByText("brew install rclone")).toBeHidden();
      // And the choice is kept for the next visit.
      await page.reload();
      await expect(page.getByRole("tab", { name: "Debian" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.getByText("sudo apt install rclone")).toBeVisible();
    });

    test("a package-install block names only the packages and shows the command of each manager", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const tabs = page
        .getByRole("tablist")
        .filter({ has: page.getByRole("tab", { name: "pnpm" }) })
        .nth(1);
      expect(await tabNames(tabs.getByRole("tab"))).toEqual(["npm", "pnpm", "yarn", "bun"]);
      await expect(page.getByText("npm install astro", { exact: true })).toBeVisible();
      await tabs.getByRole("tab", { name: "bun" }).click();
      await expect(page.getByText("bun add astro", { exact: true })).toBeVisible();
      await expect(page.getByText("npm install astro", { exact: true })).toBeHidden();
    });

    test("a block numbers its lines from the line its fence names, and can leave out the copy button", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const config = block(page, 'site: "https://example.com"');
      await expect(config).toContainText("astro.config.mjs");
      const lines = config.locator("[data-line]");
      await expect(lines).toHaveCount(3);
      expect(await lineNumber(lines.nth(0))).toBe('"4"');
      expect(await lineNumber(lines.nth(2))).toBe('"6"');
      await expect(config.getByRole("button", { name: COPY[locale]["code.copy"] })).toHaveCount(0);
    });

    test("a tab-group shares the reader's choice with the tabs of that name on another page", async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const set = page
        .getByRole("tablist")
        .filter({ has: page.getByRole("tab", { name: "Windows" }) });
      await expect(set.getByRole("tab", { name: "macOS" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.getByText("open -a Terminal", { exact: true })).toBeVisible();
      await set.getByRole("tab", { name: "Windows" }).click();
      await expect(page.getByText("Start-Process powershell", { exact: true })).toBeVisible();
      await expect(page.getByText("open -a Terminal", { exact: true })).toBeHidden();
      // The writing guide's own `shell` tabs open on the same choice.
      await page.goto(pageAt(locale, "/docs/writing").path);
      const shell = page
        .getByRole("tablist")
        .filter({ has: page.getByRole("tab", { name: "Windows" }) })
        .last();
      await expect(shell.getByRole("tab", { name: "Windows" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });
  });
}

test.describe("the command of a package manager", () => {
  const COMMANDS = {
    npm: "npm install --save-dev vitest",
    pnpm: "pnpm add --save-dev vitest",
    yarn: "yarn add --save-dev vitest",
    bun: "bun add --save-dev vitest",
  } as const;

  for (const locale of LOCALES) {
    test(`offers npm, pnpm, Yarn and Bun, and shows the command of the one picked, in ${locale}`, async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const tabs = managers(page);
      expect(await tabNames(tabs.getByRole("tab"))).toEqual(["npm", "pnpm", "yarn", "bun"]);
      await expect(tabs.getByRole("tab", { name: "npm", exact: true })).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.getByText(COMMANDS.npm, { exact: true })).toBeVisible();
      for (const name of ["pnpm", "yarn", "bun"] as const) {
        await tabs.getByRole("tab", { name }).click();
        await expect(tabs.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
        await expect(page.getByText(COMMANDS[name], { exact: true })).toBeVisible();
        await expect(page.getByText(COMMANDS.npm, { exact: true })).toBeHidden();
      }
    });
  }

  test("stays the one the reader picked, on a reload and on the page in the other language", async ({
    page,
  }) => {
    await page.goto(guide("en"));
    await managers(page).getByRole("tab", { name: "yarn" }).click();
    await page.reload();
    await expect(managers(page).getByRole("tab", { name: "yarn" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText(COMMANDS.yarn, { exact: true })).toBeVisible();
    await page.goto(guide("zh-CN"));
    await expect(managers(page).getByRole("tab", { name: "yarn" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText(COMMANDS.yarn, { exact: true })).toBeVisible();
  });

  test("is reached by the arrow keys", async ({ page }) => {
    await page.goto(guide("en"));
    const tabs = managers(page).getByRole("tab");
    await tabs.first().focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText(COMMANDS.pnpm, { exact: true })).toBeVisible();
  });
});

test.describe("copying a block", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "the clipboard is read in Chromium");

  for (const locale of LOCALES) {
    test(`puts the code of a block on the clipboard, and says so for a moment, in ${locale}`, async ({
      page,
      context,
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(guide(locale));
      const titled = block(page, "Hello, ${name}");
      const button = titled.getByRole("button", { name: COPY[locale]["code.copy"] });
      await button.click();
      expect(await clipboard(page)).toBe('const name = "Davloom";\nconsole.log(`Hello, ${name}`);');
      await expect(titled.getByRole("button", { name: COPY[locale]["code.copied"] })).toBeVisible();
      // It goes back to offering the copy.
      await expect(button).toBeVisible();
    });
  }

  test("copies a diff as it is drawn, and the command that is picked", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(guide("en"));
    await block(page, 'const name = "Loom"')
      .getByRole("button", { name: COPY.en["code.copy"] })
      .click();
    // The block is a diff: what it holds is the patch, lines with their signs, as GitHub copies one.
    expect(await clipboard(page)).toBe('-const name = "Davloom";\n+const name = "Loom";');
    // The command is the one of the tab that is open.
    await managers(page).getByRole("tab", { name: "pnpm" }).click();
    await block(page, "pnpm add --save-dev vitest")
      .getByRole("button", { name: COPY.en["code.copy"] })
      .click();
    expect(await clipboard(page)).toBe("pnpm add --save-dev vitest");
  });

  test("is done from the keyboard, and a refusal of the clipboard says nothing was copied", async ({
    page,
    context,
  }) => {
    await page.goto(guide("en"));
    const titled = block(page, "Hello, ${name}");
    const button = titled.getByRole("button", { name: COPY.en["code.copy"] });
    // The browser refuses the clipboard: the button must not claim it copied.
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error("denied")) },
      });
    });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toBeVisible();
    await expect(titled.getByRole("button", { name: COPY.en["code.copied"] })).toHaveCount(0);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    // And with the clipboard back, the same key copies.
    await page.reload();
    await block(page, "Hello, ${name}").getByRole("button", { name: COPY.en["code.copy"] }).focus();
    await page.keyboard.press("Space");
    expect(await clipboard(page)).toContain("console.log");
  });
});
