import type { Page } from "@playwright/test";
import type { Document, Element as ParsedElement } from "happy-dom";
import { axeViolations } from "../axe";
import { expect, test } from "./fixtures";
import { readPage } from "./html";
import {
  COPY,
  GRAPH_BASE,
  LOCALES,
  PAGES,
  insideWindow,
  isDark,
  openSidebar,
  prefix,
  sideways,
  type Locale,
} from "./site";

// The map of the links between the pages of the documentation, and the block under each page that
// lists the same links: the lines are the links the pages really have, a pick on the map opens the
// page, the keyboard walks it, and without a script the lists say all of it.

const DOCS = PAGES.filter((page) => page.kind === "docs");
const graphPath = (locale: Locale) => `${prefix(locale)}${GRAPH_BASE}`;

/** The addresses of the list under the heading `title` inside `root`, or none when it has none. */
const listUnder = (document: Document, root: ParsedElement, title: string): string[] => {
  const heading = [...root.querySelectorAll("h4")].find(
    (candidate) => candidate.textContent.trim() === title,
  );
  if (heading === undefined) throw new Error(`no heading "${title}"`);
  const list = document.querySelector(`[aria-labelledby="${heading.id}"]`);
  return list === null || !root.contains(list)
    ? []
    : [...list.querySelectorAll("a[href]")].map((link) => link.getAttribute("href") ?? "");
};

/** Every page of the map's index, with the pages it links to and the pages that link to it. */
const indexOf = (document: Document, locale: Locale) =>
  [...document.querySelectorAll("[data-graph-page]")].map((article) => ({
    href: article.querySelector("h3 a")?.getAttribute("href") ?? "",
    outgoing: listUnder(document, article, COPY[locale]["graph.outgoing"]),
    incoming: listUnder(document, article, COPY[locale]["graph.incoming"]),
  }));

interface PageLinks {
  /** The pages the block under the page says it links to, and those it says link to it. */
  readonly outgoing: string[];
  readonly incoming: string[];
  /** The page's own links in its main area, without a fragment: not the block's, not the pager's. */
  readonly text: string[];
}

/**
 * The block under the open page and the links of its text, read in the browser: the HTML of a page
 * with diagrams and formulas is more than the document reader of `./html` parses whole. A link in
 * the result of a Markdown example shows what the Markdown beside it draws, and is not one of the
 * page's own.
 */
const linksOn = (page: Page, locale: Locale): Promise<PageLinks> =>
  page.evaluate(
    ({ outgoing, incoming, preview, pager }) => {
      const block = document.querySelector("[data-page-links]");
      if (block === null) throw new Error(`no block of links under ${document.title}`);
      const listUnderTitle = (title: string) => {
        const heading = [...block.querySelectorAll("h3")].find(
          (candidate) => candidate.textContent.trim() === title,
        );
        if (heading === undefined) throw new Error(`no heading "${title}"`);
        const list = block.querySelector(`[aria-labelledby="${heading.id}"]`);
        return list === null
          ? []
          : [...list.querySelectorAll("a[href]")].map((link) => link.getAttribute("href") ?? "");
      };
      const inExample = (link: Element) => {
        const panel = link.closest('[role="tabpanel"]');
        if (panel === null) return false;
        const tab = document.querySelector(`[aria-controls="${panel.id}"]`);
        return tab?.getAttribute("data-tab-value") === preview;
      };
      const text = [...document.querySelectorAll("main a[href^='/'], [role='main'] a[href^='/']")]
        .filter((link) => link.closest("[data-page-links]") === null)
        .filter((link) => link.closest("nav") === null && !inExample(link))
        .filter((link) => !pager.some((word) => link.ariaLabel?.startsWith(word) === true))
        .map((link) => (link.getAttribute("href") ?? "").split("#")[0] ?? "");
      return {
        outgoing: listUnderTitle(outgoing),
        incoming: listUnderTitle(incoming),
        text: [...new Set(text)],
      };
    },
    {
      outgoing: COPY[locale]["graph.outgoing"],
      incoming: COPY[locale]["graph.incoming"],
      preview: COPY[locale]["doc.example.preview"],
      pager: [COPY[locale]["pager.previous"], COPY[locale]["pager.next"]],
    },
  );

const chartOf = (page: Page, locale: Locale) =>
  page.getByRole("img", { name: COPY[locale]["graph.chart"] });
const dotsOf = (page: Page, locale: Locale) =>
  chartOf(page, locale).locator('[data-ts-key^="pages:"]');
const linesOf = (page: Page, locale: Locale) =>
  chartOf(page, locale).locator('line[data-ts-key^="links:"]');

/** Waits until the animations that end have ended, so a check sees the page as a visitor does. */
const settled = (page: Page): Promise<unknown> =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );

// One test for each page of the documentation, so a failure names the page.
test.describe("the links under a page", () => {
  for (const entry of DOCS) {
    test(`of ${entry.path} in ${entry.locale} are the links its text has, and those to it, as the map lists them`, async ({
      page,
      request,
    }) => {
      await page.goto(entry.path);
      const { outgoing, incoming, text } = await linksOn(page, entry.locale);
      // The map of the links lists the page with the same links as the block under it.
      const index = await readPage(request, graphPath(entry.locale), (document) =>
        indexOf(document, entry.locale),
      );
      const listed = index.find((candidate) => candidate.href === entry.path);
      expect(listed, `${entry.path} on the map`).toBeDefined();
      expect({ outgoing: listed?.outgoing, incoming: listed?.incoming }, entry.path).toEqual({
        outgoing,
        incoming,
      });
      const pages = new Set(
        DOCS.filter((candidate) => candidate.locale === entry.locale).map((doc) => doc.path),
      );
      // What the text links to, among the pages of the documentation, is what the block lists.
      const linked = text.filter((href) => pages.has(href) && href !== entry.path);
      expect(outgoing.toSorted(), entry.path).toEqual(linked.toSorted());
      // And the pages the block says link here are those whose links, on the map, include this
      // one: each of their own tests checks that the map lists what its text links to, so this
      // needs no visit to each of them, and the test does not grow with the pages linking here.
      const linkingHere = index
        .filter((candidate) => candidate.outgoing.includes(entry.path))
        .map((candidate) => candidate.href);
      expect(incoming.toSorted(), `the pages linking to ${entry.path}`).toEqual(
        linkingHere.toSorted(),
      );
    });
  }
});

test.describe("the map of the links", () => {
  for (const locale of LOCALES) {
    const path = graphPath(locale);
    const copy = COPY[locale];

    // That each page is listed with the links the page itself shows is checked page by page, in
    // "the links under a page" above, so no one test visits every page.
    test(`in ${locale} lists every page of the documentation, and no other`, async ({
      request,
    }) => {
      const index = await readPage(request, path, (document) => indexOf(document, locale));
      expect(index.map((entry) => entry.href).toSorted()).toEqual(
        DOCS.filter((entry) => entry.locale === locale)
          .map((entry) => entry.path)
          .toSorted(),
      );
    });

    test(`in ${locale} draws a dot for each page and a line for each link`, async ({
      page,
      request,
    }) => {
      const index = await readPage(request, path, (document) => indexOf(document, locale));
      await page.goto(path);
      await expect(dotsOf(page, locale)).toHaveCount(index.length);
      await expect(linesOf(page, locale)).toHaveCount(
        index.reduce((sum, entry) => sum + entry.outgoing.length, 0),
      );
      expect(await insideWindow(page, chartOf(page, locale))).toBe(true);
      expect(await sideways(page)).toEqual([]);
    });

    test(`in ${locale} opens the page of a dot that is clicked`, async ({ page, request }) => {
      const index = await readPage(request, path, (document) => indexOf(document, locale));
      await page.goto(path);
      const dot = dotsOf(page, locale).first();
      await dot.scrollIntoViewIfNeeded();
      const box = await dot.boundingBox();
      if (box === null) throw new Error("the first dot is not drawn");
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page).toHaveURL(index[0]?.href ?? "");
      await expect(page.locator("[data-page-links]")).toBeVisible();
    });

    test(`in ${locale} is walked with the keyboard, and Enter opens the page`, async ({
      page,
      request,
    }) => {
      const index = await readPage(request, path, (document) => indexOf(document, locale));
      await page.goto(path);
      const status = page.locator("[data-docs-graph]").getByRole("status");
      await expect(status).toHaveText(copy["graph.hint"]);
      const chart = chartOf(page, locale);
      // The map is a stop of the Tab key.
      await expect(chart).toHaveAttribute("tabindex", "0");
      await chart.focus();
      await expect(chart).toBeFocused();
      await page.keyboard.press("Home");
      await expect(status).not.toHaveText(copy["graph.hint"]);
      const first = (await status.textContent()) ?? "";
      await page.keyboard.press("ArrowRight");
      await expect(status).not.toHaveText(first);
      await page.keyboard.press("Enter");
      await expect(page).not.toHaveURL(path);
      expect(index.map((entry) => entry.href)).toContain(new URL(page.url()).pathname);
    });

    test(`in ${locale} is reached from the block under a page and from the sidebar`, async ({
      page,
    }) => {
      await page.goto(`${prefix(locale)}/docs`);
      await page
        .locator("[data-page-links]")
        .getByRole("link", { name: copy["graph.seeAll"] })
        .click();
      await expect(page).toHaveURL(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(copy["graph.title"]);
      await expect(chartOf(page, locale)).toBeVisible();
      const entry = (await openSidebar(page, locale)).getByRole("link", {
        name: copy["graph.title"],
      });
      await expect(entry).toHaveAttribute("href", path);
      await expect(entry).toHaveAttribute("aria-current", "page");
    });

    for (const scheme of ["light", "dark"] as const) {
      test.describe(`in ${scheme} mode`, () => {
        test.use({ colorScheme: scheme });

        test(`in ${locale} draws on the page's own colors, and axe-core finds nothing`, async ({
          page,
        }) => {
          await page.goto(path);
          // Waits for the map with `waitFor`, not with `expect(...).toBeVisible()`: in Firefox,
          // Playwright's `expect` polling while the map mounts leaves the content process to crash
          // (SIGSEGV) under the audit that follows, seconds later. The page itself does nothing then
          // (no mutation, frame or request), and with any other wait the whole audit passes.
          await dotsOf(page, locale).first().waitFor({ state: "visible" });
          expect(await isDark(page)).toBe(scheme === "dark");
          // A page's name is light on a dark page and dark on a light one.
          const lightness = await chartOf(page, locale)
            .locator("text")
            .first()
            .evaluate((element) => {
              const [red = 0, green = 0, blue = 0] = (
                getComputedStyle(element).fill.match(/[\d.]+/g) ?? []
              ).map(Number);
              return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
            });
          if (scheme === "dark") expect(lightness).toBeGreaterThan(0.6);
          else expect(lightness).toBeLessThan(0.4);
          await chartOf(page, locale).focus();
          await page.keyboard.press("Home");
          await settled(page);
          expect(await axeViolations(page)).toEqual([]);
        });
      });
    }

    test.describe("without scripts", () => {
      // Without a script the browser refuses the module preloads the page lists, and says so.
      test.use({ javaScriptEnabled: false, expected: { ignore: [/^requestfailed: .* csp$/] } });

      test(`in ${locale} says the map needs the browser and still lists every link`, async ({
        page,
      }) => {
        await page.goto(path, { waitUntil: "load" });
        await expect(page.getByText(copy["graph.loading"])).toBeVisible();
        await expect(page.locator("[data-docs-graph] svg")).toHaveCount(0);
        await expect(page.locator("[data-graph-page]")).toHaveCount(
          DOCS.filter((entry) => entry.locale === locale).length,
        );
        await expect(
          page.locator("[data-graph-page]").first().getByRole("link").first(),
        ).toBeVisible();
      });
    });
  }
});
