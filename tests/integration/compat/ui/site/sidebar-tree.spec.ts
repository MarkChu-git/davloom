import type { Page } from "@playwright/test";
import { nav, type DocPage } from "../../../../../apps/site/src/content/nav";
import { axeViolations } from "../axe";
import { expect, test } from "./fixtures";
import {
  COPY,
  GITHUB,
  LOCALES,
  PHONE_MAX,
  STORAGE,
  openSidebar,
  pageAt,
  prefix,
  type Locale,
} from "./site";

// What the engine's layout options look like on the site: a sidebar with a folder that opens and
// closes, a label above some of its pages and a link to another site; the trail through the folder;
// the line under each card of the pager; the color mode control with the device's own mode; the
// pages a mistyped address may have meant; and the writing direction of each language.

const pageOf = (slug: string): DocPage => {
  const found = nav.pages.find((candidate) => candidate.slug === slug);
  if (found === undefined) throw new Error(`the site has no page ${slug}`);
  return found;
};

/** The words of the site in a language: a group's, a folder's or a link's, and a page's. */
const words = (locale: Locale) => ({
  title: (title: string) => nav.groupTitle(title, locale),
  label: (slug: string) => nav.pageText(pageOf(slug), locale).label,
  description: (slug: string) => nav.pageText(pageOf(slug), locale).description,
  path: (slug: string) => nav.docPath(pageOf(slug), locale),
});

/** Astryx's own words on the button beside a folder (`@astryx.sideNavItem.expand`). */
const EXPAND: Record<Locale, (label: string) => string> = {
  en: (label) => `Expand ${label}`,
  "zh-CN": (label) => `展开 ${label}`,
};
const COLLAPSE: Record<Locale, (label: string) => string> = {
  en: (label) => `Collapse ${label}`,
  "zh-CN": (label) => `折叠 ${label}`,
};

/**
 * Waits until what has just opened stands still, as a11y.spec.ts does: axe-core measures what
 * shows at the instant it runs.
 */
const settled = (page: Page): Promise<unknown> =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) <= PHONE_MAX;

for (const locale of LOCALES) {
  const w = words(locale);
  const folder = w.title("Writing the docs");
  const inside = w.label("writing/code");

  test.describe(`the sidebar's folder in ${locale}`, () => {
    test(`is closed on ${w.path("quickstart")}, and opens and closes from its button`, async ({
      page,
    }) => {
      await page.goto(w.path("quickstart"));
      const sidebar = await openSidebar(page, locale);
      const title = sidebar.getByRole("link", { name: folder, exact: true });
      await expect(title).toHaveAttribute("href", w.path("writing"));
      const child = sidebar.getByRole("link", { name: inside, exact: true });
      await expect(child).toBeHidden();
      await sidebar.getByRole("button", { name: EXPAND[locale](folder) }).click();
      await expect(child).toBeVisible();
      await expect(child).toHaveAttribute("href", w.path("writing/code"));
      await sidebar.getByRole("button", { name: COLLAPSE[locale](folder) }).click();
      await expect(child).toBeHidden();
    });

    test(`is open on ${w.path("writing/code")}, with the page marked`, async ({ page }) => {
      await page.goto(w.path("writing/code"));
      const sidebar = await openSidebar(page, locale);
      const child = sidebar.getByRole("link", { name: inside, exact: true });
      await expect(child).toBeVisible();
      await expect(child).toHaveAttribute("aria-current", "page");
      await expect(sidebar.getByRole("button", { name: COLLAPSE[locale](folder) })).toBeVisible();
    });

    test(`marks the folder itself on its own page, ${w.path("writing")}`, async ({ page }) => {
      await page.goto(w.path("writing"));
      const sidebar = await openSidebar(page, locale);
      await expect(sidebar.getByRole("link", { name: folder, exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(sidebar.getByRole("link", { name: inside, exact: true })).toBeVisible();
    });

    test(`is in the trail above ${w.path("writing/diagrams")}, linking to its page`, async ({
      page,
    }) => {
      await page.goto(w.path("writing/diagrams"));
      const trail = page.getByRole("navigation", { name: COPY[locale]["doc.breadcrumb"] });
      await expect(trail.getByRole("listitem")).toHaveText([
        new RegExp(COPY[locale]["nav.docs"]),
        new RegExp(w.title("For contributors")),
        new RegExp(folder),
        new RegExp(w.label("writing/diagrams")),
      ]);
      await expect(trail.getByRole("link", { name: folder, exact: true })).toHaveAttribute(
        "href",
        w.path("writing"),
      );
      await expect(
        trail.getByRole("link", { name: w.title("For contributors"), exact: true }),
      ).toHaveCount(0);
    });

    test(`passes axe-core with the folder open on ${w.path("writing/mdx")}`, async ({ page }) => {
      await page.goto(w.path("writing/mdx"));
      const sidebar = await openSidebar(page, locale);
      // Firefox: wait for the element itself right before the audit.
      await sidebar.getByRole("link", { name: w.label("writing/mdx"), exact: true }).waitFor();
      await settled(page);
      expect(await axeViolations(page)).toEqual([]);
    });
  });

  test.describe(`the sidebar's label and link to another site in ${locale}`, () => {
    test(`label the pages for maintainers on ${w.path("deployment/release")}`, async ({ page }) => {
      await page.goto(w.path("deployment/release"));
      const sidebar = await openSidebar(page, locale);
      const label = sidebar.getByText(w.title("For maintainers"), { exact: true });
      await expect(label).toBeVisible();
      const release = sidebar.getByRole("link", {
        name: w.label("deployment/release"),
        exact: true,
      });
      await expect(release).toHaveAttribute("aria-current", "page");
      const [labelBox, releaseBox] = [await label.boundingBox(), await release.boundingBox()];
      expect(labelBox?.y ?? Infinity).toBeLessThan(releaseBox?.y ?? 0);
    });

    test(`open the source code in a new tab, saying so, from ${w.path("security")}`, async ({
      page,
    }) => {
      await page.goto(w.path("security"));
      const sidebar = await openSidebar(page, locale);
      const name = `${w.title("Source code on GitHub")} ${COPY[locale]["nav.newTab"]}`;
      const link = sidebar.getByRole("link", { name, exact: true });
      await expect(link).toHaveAttribute("href", GITHUB);
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link.getByRole("img", { name: COPY[locale]["nav.newTab"] })).toBeVisible();
    });
  });

  test.describe(`the pager in ${locale}`, () => {
    test(`says what the next page is about on ${w.path("quickstart")}`, async ({ page }) => {
      await page.goto(w.path("quickstart"));
      const next = nav.neighbours(pageOf("quickstart")).next;
      if (next === undefined) throw new Error("the quickstart has no next page");
      const description = nav.pageText(next, locale).description;
      // The list of links under the text names the page too; the pager's line is a supporting text.
      const line = page
        .getByRole("main")
        .getByText(description, { exact: true })
        .and(page.locator('[data-type="supporting"]'));
      await expect(line).toBeVisible();
    });
  });

  test.describe(`the color mode control of the sidebar in ${locale}`, () => {
    const copy = COPY[locale];

    test(`chooses dark, keeps it, and goes back to the device's mode on ${w.path("api")}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(w.path("api"));
      let sidebar = await openSidebar(page, locale);
      let group = sidebar.getByRole("group", { name: copy["theme.choose"] });
      await expect(group.getByRole("button", { name: copy["theme.system"] })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await group.getByRole("button", { name: copy["theme.dark"] }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE.appearance)).toBe(
        "dark",
      );
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      sidebar = await openSidebar(page, locale);
      group = sidebar.getByRole("group", { name: copy["theme.choose"] });
      await expect(group.getByRole("button", { name: copy["theme.dark"] })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await group.getByRole("button", { name: copy["theme.system"] }).click();
      await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.*/);
      expect(
        await page.evaluate((key) => localStorage.getItem(key), STORAGE.appearance),
      ).toBeNull();
    });

    test(`names its choices in words and fits the sidebar on ${w.path("connect")}`, async ({
      page,
    }) => {
      await page.goto(w.path("connect"));
      const sidebar = await openSidebar(page, locale);
      const group = sidebar.getByRole("group", { name: copy["theme.choose"] });
      await expect(group.getByRole("button")).toHaveCount(3);
      await expect(sidebar.getByText(copy["theme.choose"], { exact: true })).toBeVisible();
      const [box, room] = [await group.boundingBox(), await sidebar.boundingBox()];
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(
        (room?.x ?? 0) + (room?.width ?? 0) + 1,
      );
      if (!isPhone(page)) {
        await group.getByRole("button", { name: copy["theme.light"] }).hover();
        await expect(page.getByRole("tooltip", { name: copy["theme.light"] })).toBeVisible();
      }
    });
  });

  test.describe(`the page of a mistyped address in ${locale}`, () => {
    // The page answers with the status 404, which the browser logs; nothing else is let through.
    test.use({
      expected: {
        ignore: [/^HTTP 404: /, /^console\.error: Failed to load resource: .* status of 404/],
      },
    });

    test(`offers the page it may have meant at ${prefix(locale)}/docs/dockr`, async ({ page }) => {
      const response = await page.goto(`${prefix(locale)}/docs/dockr`);
      expect(response?.status()).toBe(404);
      const heading = page.getByRole("heading", {
        level: 2,
        name: COPY[locale]["notFound.suggestions"],
      });
      await heading.waitFor();
      const link = page
        .getByRole("main")
        .getByRole("link", { name: w.label("deployment/docker"), exact: true });
      await expect(link).toHaveAttribute("href", w.path("deployment/docker"));
      await expect(
        page.getByText(w.description("deployment/docker"), { exact: true }),
      ).toBeVisible();
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${w.path("deployment/docker")}$`));
    });

    test(`passes axe-core with its suggestions at ${prefix(locale)}/docs/securty`, async ({
      page,
    }) => {
      await page.goto(`${prefix(locale)}/docs/securty`);
      await page
        .getByRole("main")
        .getByRole("link", { name: w.label("security"), exact: true })
        .waitFor();
      await settled(page);
      expect(await axeViolations(page)).toEqual([]);
    });
  });

  test(`writes ${pageAt(locale, "/docs/quickstart").path} left to right`, async ({ page }) => {
    await page.goto(pageAt(locale, "/docs/quickstart").path);
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });
}
