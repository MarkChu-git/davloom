import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, PAGES, SAMPLE, bar, pageAt, prefix, type Locale } from "./site";

// What frames the text of a page of the documentation: the trail that says where it is, the date it
// last changed, the links to edit it or report a problem, the link each heading has to itself, the
// list of sections that folds above the text on a narrow window, and the sections of the sidebar.

const DOCS = PAGES.filter((page) => page.kind === "docs");
const DOCKER = "/docs/deployment/docker";

const trail = (page: Page, locale: Locale) =>
  page.getByRole("navigation", { name: COPY[locale]["doc.breadcrumb"] });

/** How a day reads on a page, in each language: "Nov 25, 2026" and "2026年12月5日". */
const DAY: Record<Locale, RegExp> = {
  en: /Last updated [A-Z][a-z]{2} \d{1,2}, \d{4}/,
  "zh-CN": /最后更新于 \d{4}年\d{1,2}月\d{1,2}日/,
};

test.describe("the trail above a page", () => {
  const GROUP: Record<Locale, string[]> = {
    en: ["Documentation", "Install and run", "Docker"],
    "zh-CN": ["文档", "安装与运行", "Docker"],
  };

  for (const locale of LOCALES) {
    test(`names the place of the page, from the documentation to the page, in ${locale}`, async ({
      page,
    }) => {
      await page.goto(pageAt(locale, DOCKER).path);
      const crumbs = trail(page, locale).getByRole("listitem");
      await expect(crumbs).toHaveCount(GROUP[locale].length);
      // A slash sits between the steps; it is the trail's own mark, so it is left out of the names.
      expect((await crumbs.allInnerTexts()).map((text) => text.replace(/^\//, "").trim())).toEqual(
        GROUP[locale],
      );
      // Only the first step, the documentation, is a link; the group is a name and the page is here.
      await expect(trail(page, locale).getByRole("link")).toHaveCount(1);
      await expect(trail(page, locale).getByRole("link")).toHaveAttribute(
        "href",
        `${prefix(locale)}/docs`,
      );
      await expect(trail(page, locale).locator('[aria-current="page"]')).toHaveText("Docker");
    });

    test(`leads back to the first page of the documentation by a click, in ${locale}`, async ({
      page,
    }) => {
      await page.goto(pageAt(locale, DOCKER).path);
      await trail(page, locale).getByRole("link").click();
      await expect(page).toHaveURL(`${prefix(locale)}/docs`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  }

  for (const entry of DOCS) {
    test(`is on ${entry.path} in ${entry.locale}, in its HTML, and ends at the page`, async ({
      request,
    }) => {
      const html = await (await request.get(entry.path)).text();
      expect(html, entry.path).toContain(`aria-label="${COPY[entry.locale]["doc.breadcrumb"]}"`);
      expect(html, entry.path).toContain('aria-current="page"');
    });
  }
});

/** The page's HTML without its comments (React writes `<!-- -->` between texts), by a linear scan. */
const withoutComments = (html: string): string => {
  let text = "";
  let from = 0;
  for (;;) {
    const open = html.indexOf("<!--", from);
    const close = open === -1 ? -1 : html.indexOf("-->", open + 4);
    if (close === -1) return text + html.slice(from);
    text += html.slice(from, open);
    from = close + 3;
  }
};

test.describe("the date a page last changed", () => {
  for (const entry of DOCS) {
    test(`is on ${entry.path} in ${entry.locale}, in the words and the form of its language`, async ({
      request,
    }) => {
      const html = await (await request.get(entry.path)).text();
      const line = DAY[entry.locale].exec(withoutComments(html))?.[0];
      expect(line, entry.path).toBeDefined();
      const [year] = (line ?? "").match(/\d{4}/) ?? [];
      expect(Number(year), entry.path).toBeGreaterThanOrEqual(2026);
    });
  }

  for (const locale of LOCALES) {
    test(`shows under the text of the page, in ${locale}`, async ({ page }) => {
      await page.goto(pageAt(locale, DOCKER).path);
      await expect(page.getByText(DAY[locale])).toBeVisible();
    });
  }
});

test.describe("the links under a page", () => {
  for (const locale of LOCALES) {
    test(`take the reader to edit the page and to report a problem with it, in ${locale}`, async ({
      page,
      context,
    }) => {
      await page.goto(pageAt(locale, DOCKER).path);
      const edit = page.getByRole("link", { name: COPY[locale]["doc.edit"] });
      const feedback = page.getByRole("link", { name: COPY[locale]["doc.feedback"] });
      for (const link of [edit, feedback]) {
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", /\bnoopener\b/);
      }
      // The report opens a new issue that names the page, in the language the reader is in.
      const report = new URL((await feedback.getAttribute("href")) ?? "");
      expect(report.origin + report.pathname).toBe(
        "https://github.com/MarkChu-git/davloom/issues/new",
      );
      expect(report.searchParams.get("title")).toMatch(/^Docs: \S/);
      expect(report.searchParams.get("body")).toContain(
        `Page: https://davloom.hanyang.app${pageAt(locale, DOCKER).path}`,
      );
      expect(report.searchParams.get("labels")).toBe("documentation");
      // A click opens GitHub in a tab of its own and leaves this page where it was.
      const [opened] = await Promise.all([context.waitForEvent("page"), feedback.click()]);
      await expect.poll(() => opened.url()).toContain("github.com/MarkChu-git/davloom/issues/new");
      await expect(page).toHaveURL(pageAt(locale, DOCKER).path);
    });
  }
});

test.describe("the link a heading has to itself", () => {
  for (const locale of LOCALES) {
    test(`is named for what it does and goes to the heading, in ${locale}`, async ({ page }) => {
      await page.goto(pageAt(locale, DOCKER).path);
      const heading = page.getByRole("heading", { level: 2 }).first();
      const anchor = heading.getByRole("link", { name: COPY[locale]["doc.anchor"] });
      await expect(anchor).toHaveAttribute("href", /^#\S/);
      const id = (await heading.getAttribute("id")) ?? "";
      await expect(anchor).toHaveAttribute("href", `#${id}`);
      await anchor.focus();
      await page.keyboard.press("Enter");
      // A browser writes a Chinese anchor percent-encoded in the address.
      await expect(page).toHaveURL(`${pageAt(locale, DOCKER).path}#${encodeURIComponent(id)}`);
      await expect(heading).toBeInViewport();
    });
  }

  test("shows its # when the pointer is over the heading and when the keyboard is on it", async ({
    page,
    hasTouch,
  }) => {
    test.skip(
      hasTouch,
      "a screen with no pointer shows the # all the time, which another test sees",
    );
    await page.goto(DOCKER);
    const heading = page.getByRole("heading", { level: 2 }).first();
    const anchor = heading.getByRole("link", { name: COPY.en["doc.anchor"] });
    await expect(anchor).toHaveCSS("opacity", "0");
    await heading.hover();
    await expect(anchor).toHaveCSS("opacity", "1");
    await page.mouse.move(2, 2);
    await expect(anchor).toHaveCSS("opacity", "0");
    await anchor.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(anchor).toBeFocused();
    await expect(anchor).toHaveCSS("opacity", "1");
  });

  test("is shown, faintly, on a screen that has no pointer to hover with", async ({
    page,
    hasTouch,
  }) => {
    test.skip(!hasTouch, "a screen with a pointer shows it on hover");
    await page.goto(DOCKER);
    const anchor = page
      .getByRole("heading", { level: 2 })
      .first()
      .getByRole("link", { name: COPY.en["doc.anchor"] });
    await expect(anchor).toHaveCSS("opacity", "0.5");
  });

  test("is not on the title of the page, and the # is not part of the heading's text", async ({
    page,
  }) => {
    await page.goto(DOCKER);
    await expect(page.getByRole("heading", { level: 1 }).getByRole("link")).toHaveCount(0);
    const heading = page.getByRole("heading", { level: 2 }).first();
    expect(((await heading.innerText()) ?? "").trim()).toBe("With RustFS");
  });
});

test.describe("the list of sections above a narrow page", () => {
  test.beforeEach(async ({ page }) => {
    const size = page.viewportSize();
    // Under 1180 px the list has no room beside the page and folds above it; a wide window is
    // narrowed to a tablet's.
    if (size !== null && size.width > 1100) await page.setViewportSize({ width: 900, height: 900 });
  });

  for (const locale of LOCALES) {
    test(`opens, lists the headings, and takes the reader to one, in ${locale}`, async ({
      page,
    }) => {
      await page.goto(pageAt(locale, DOCKER).path);
      const fold = page.getByRole("button", { name: COPY[locale]["doc.onThisPage"] });
      await expect(fold).toBeVisible();
      await expect(fold).toHaveAttribute("aria-expanded", "false");
      await fold.click();
      await expect(fold).toHaveAttribute("aria-expanded", "true");
      const panel = page.locator(`[id="${await fold.getAttribute("aria-controls")}"]`);
      const list = panel.getByRole("link");
      await expect(list).toHaveCount(5);
      const target = list.nth(2);
      const text = ((await target.innerText()) ?? "").trim();
      await target.click();
      const id = decodeURIComponent(new URL(page.url()).hash.slice(1));
      expect(id).not.toBe("");
      const heading = page.locator(`[id="${id}"]`);
      await expect(heading).toContainText(text);
      await expect(heading).toBeInViewport();
      const top = await heading.evaluate((element) => element.getBoundingClientRect().top);
      const bottom = await bar(page, locale).nav.evaluate(
        (element) => element.getBoundingClientRect().bottom,
      );
      expect(top).toBeGreaterThanOrEqual(bottom - 1);
    });
  }

  test("closes again on a second click, and from the keyboard", async ({ page }) => {
    await page.goto(DOCKER);
    const fold = page.getByRole("button", { name: COPY.en["doc.onThisPage"] });
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await fold.focus();
    await page.keyboard.press("Enter");
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Space");
    await expect(fold).toHaveAttribute("aria-expanded", "false");
  });

  test("is not there on a page that has no section but its title", async ({ page }) => {
    await page.goto("/docs/quickstart");
    const headings = await page.getByRole("heading", { level: 2 }).count();
    const fold = page.getByRole("button", { name: COPY.en["doc.onThisPage"] });
    if (headings === 0) await expect(fold).toHaveCount(0);
    else await expect(fold).toBeVisible();
  });
});

const rail = (page: Page, locale: Locale) =>
  page.getByRole("navigation", { name: COPY[locale]["doc.onThisPage"] });

test.describe("the list of sections beside a wide page", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.skip(({ isMobile }) => isMobile, "a phone has no room for it");

  test("follows the reader down the page, a section at a time", async ({ page }) => {
    await page.goto(DOCKER);
    const links = rail(page, "en").getByRole("link");
    const current = rail(page, "en").locator('a[aria-current="true"]');
    await expect(current).toHaveCount(1);
    const headings = ["with-rustfs", "behind-a-reverse-proxy", "settings"];
    for (const id of headings) {
      // Scroll as a reader does, with the wheel, until the heading is at the top of the page.
      await page.locator(`#${id}`).evaluate((element) => element.scrollIntoView());
      await expect(current).toHaveAttribute("href", `#${id}`);
      await expect(current).toHaveCount(1);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(current).toHaveAttribute("href", `#${headings[0]}`);
    await expect(links).toHaveCount(5);
  });

  test("stays beside the text while the page scrolls", async ({ page }) => {
    await page.goto(DOCKER);
    const before = await rail(page, "en").boundingBox();
    await page.keyboard.press("End");
    await expect(rail(page, "en").getByRole("link").last()).toBeInViewport();
    const after = await rail(page, "en").boundingBox();
    expect(after?.y).toBeCloseTo(before?.y ?? 0, -1);
  });
});

test.describe("the sidebar's sections", () => {
  const SECTIONS: Record<Locale, string[]> = {
    // A label above some pages of a group ("For maintainers") and a folder ("Writing the docs")
    // are groups of pages too.
    en: [
      "Get started",
      "Install and run",
      "For maintainers",
      "How it works",
      "For contributors",
      "Writing the docs",
      "Reference",
    ],
    "zh-CN": ["开始使用", "安装与运行", "写给维护者", "工作原理", "参与贡献", "编写文档", "参考"],
  };

  test.use({ viewport: { width: 1440, height: 900 } });
  test.skip(({ isMobile }) => isMobile, "a phone has the menu in its place");

  for (const locale of LOCALES) {
    for (const entry of [
      pageAt(locale, "/docs"),
      pageAt(locale, DOCKER),
      pageAt(locale, "/docs/security"),
    ]) {
      test(`are the same groups of pages, in order, on ${entry.path} in ${locale}`, async ({
        page,
      }) => {
        await page.goto(entry.path);
        const titles = await page
          .getByRole("navigation", { name: COPY[locale]["nav.documentation"] })
          .first()
          .getByRole("group")
          .evaluateAll((groups) =>
            groups.map((group) => {
              // A closed folder shows none of its pages; its name is the label it points to.
              const label = document.getElementById(group.getAttribute("aria-labelledby") ?? "");
              if (label !== null) return (label.textContent ?? "").trim();
              return group instanceof HTMLElement ? group.innerText.split("\n")[0] : "";
            }),
          );
        expect(titles, entry.path).toEqual(SECTIONS[locale]);
      });
    }
  }

  test("show the page of a group that is open, and keep the sidebar in view while the page scrolls", async ({
    page,
  }) => {
    await page.goto(DOCKER);
    const sidebar = page.getByRole("navigation", { name: COPY.en["nav.documentation"] }).first();
    await expect(sidebar.getByRole("group", { name: "Install and run" })).toContainText("Docker");
    const before = await sidebar.boundingBox();
    await page.keyboard.press("End");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    const after = await sidebar.boundingBox();
    expect(after?.y).toBeCloseTo(before?.y ?? 0, -1);
  });
});

test("the samples this spec relies on are in the build", () => {
  expect(SAMPLE.length).toBeGreaterThan(0);
  expect(DOCS.some((entry) => entry.base === DOCKER)).toBe(true);
});
