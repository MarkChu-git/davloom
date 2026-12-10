import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { en } from "../../../../../apps/site/src/i18n/messages/en";
import { zhCN } from "../../../../../apps/site/src/i18n/messages/zh-CN";

// What the website's specs share: the pages the build wrote, the words of each language, and the
// few questions about a page that several specs ask.

/** Where the build wrote the pages. */
export const DIST = resolve(import.meta.dirname, "../../../../../apps/site/dist/client");

export type Locale = "en" | "zh-CN";
export const LOCALES: readonly Locale[] = ["en", "zh-CN"];

/** The words of the site, which the pages and the specs both read from apps/site/src/i18n. */
export const COPY = { en, "zh-CN": zhCN } as const;

export type Kind = "home" | "docs" | "graph" | "reference" | "endpoint";

/** The map of the links between the pages of the documentation, without the language segment. */
export const GRAPH_BASE = "/docs/graph";

export interface SitePage {
  /** The address a browser asks for. */
  readonly path: string;
  readonly locale: Locale;
  /** The address without the language segment. */
  readonly base: string;
  readonly kind: Kind;
}

const htmlFiles = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "assets" ? [] : htmlFiles(path);
    return entry.name.endsWith(".html") ? [path] : [];
  });

export const withoutZh = (path: string): string =>
  path === "/zh" ? "/" : path.startsWith("/zh/") ? path.slice(3) : path;

const kindOf = (base: string): Kind =>
  base === "/"
    ? "home"
    : base === GRAPH_BASE
      ? "graph"
      : base === "/reference"
        ? "reference"
        : base.startsWith("/reference/")
          ? "endpoint"
          : "docs";

/**
 * Every page the build wrote except the 404 page, read from the files themselves, so a page the
 * build gains or loses changes what the specs cover without an edit here.
 */
export const PAGES: readonly SitePage[] = htmlFiles(DIST)
  .map((file) =>
    file
      .slice(DIST.length)
      .replace(/\\/g, "/")
      .replace(/\.html$/, ""),
  )
  .filter((path) => path !== "/404" && path !== "/zh/404")
  .map((path) => (path === "/index" ? "/" : path))
  .toSorted()
  .map((path): SitePage => {
    const base = withoutZh(path);
    return {
      path,
      locale: path === "/zh" || path.startsWith("/zh/") ? "zh-CN" : "en",
      base,
      kind: kindOf(base),
    };
  });

/** One page of each kind in each language, for the specs that do not need all of them. */
export const SAMPLE: readonly SitePage[] = LOCALES.flatMap((locale) =>
  (["home", "docs", "reference", "endpoint"] as const).flatMap((kind) => {
    const page = PAGES.find((candidate) => candidate.locale === locale && candidate.kind === kind);
    return page === undefined ? [] : [page];
  }),
);

export const pageAt = (locale: Locale, base: string): SitePage => {
  const page = PAGES.find((candidate) => candidate.locale === locale && candidate.base === base);
  if (page === undefined) throw new Error(`the build has no page ${base} in ${locale}`);
  return page;
};

export const prefix = (locale: Locale): string => (locale === "zh-CN" ? "/zh" : "");

export const GITHUB = "https://github.com/MarkChu-git/davloom";

/** The window widths where the layout changes: the menu at 760, the page outline at 1180. */
export const WIDTHS = [
  320, 360, 390, 430, 600, 759, 760, 761, 820, 1024, 1180, 1181, 1440, 1920,
] as const;
export const PHONE_MAX = 760;
export const OUTLINE_MAX = 1180;

/**
 * Whatever reaches past a side of the window, or makes the page scroll sideways, as one line per
 * element. A box that scrolls sideways on purpose, such as a code block or a table, may be wider
 * inside, but never wider than the window.
 */
export const sideways = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width) {
      found.push(`the page scrolls: ${document.documentElement.scrollWidth} > ${width}`);
    }
    for (const element of document.querySelectorAll("body *")) {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") continue;
      // What an SVG draws is clipped by the SVG itself, on purpose: KaTeX draws a long radical sign
      // in a short box and shows the part that fits. The SVG's own box is still checked.
      if (element instanceof SVGElement && element.tagName.toLowerCase() !== "svg") continue;
      const box = element.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      // A box that scrolls on purpose holds what is wider than it. One that only clips cuts the
      // content off, which a reader cannot reach: that counts, as a card wider than the screen does.
      let scrolled = false;
      for (let up = element.parentElement; up !== null && !scrolled; up = up.parentElement) {
        const ancestor = getComputedStyle(up);
        if (ancestor.overflowX === "visible") continue;
        if (ancestor.overflowX === "auto" || ancestor.overflowX === "scroll") {
          scrolled = true;
          continue;
        }
        const clip = up.getBoundingClientRect();
        // A box a pixel wide that clips is text for screen readers only, such as the MathML beside
        // a formula KaTeX sets: nobody sees it, so what it holds reaches past nothing.
        if (clip.width <= 1 && clip.height <= 1) {
          scrolled = true;
          continue;
        }
        if (box.right > clip.right + 2 || box.left < clip.left - 2) {
          found.push(
            `${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim().slice(0, 40)}" is cut off by ${up.tagName.toLowerCase()}: ${Math.round(box.left)}..${Math.round(box.right)} in ${Math.round(clip.left)}..${Math.round(clip.right)}`,
          );
          scrolled = true;
        }
      }
      if (scrolled) continue;
      if (box.right > width + 1 || box.left < -1) {
        found.push(
          `${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim().slice(0, 40)}" ${Math.round(box.left)}..${Math.round(box.right)} of ${width}`,
        );
      }
    }
    return found.slice(0, 10);
  });

/** Whether the element lies wholly inside the window. */
export const insideWindow = async (page: Page, locator: Locator, margin = 0): Promise<boolean> => {
  const box = await locator.boundingBox();
  const size = page.viewportSize();
  if (box === null || size === null) return false;
  return box.x >= margin - 0.5 && box.x + box.width <= size.width - margin + 0.5 && box.y >= -0.5;
};

/** The luminance of the page's background, 0 for black and 1 for white. */
export const backgroundLuminance = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const channels = (
      getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) ?? ["255", "255", "255"]
    )
      .slice(0, 3)
      .map(Number)
      .map((value) => {
        const unit = value / 255;
        return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
      });
    const [red = 1, green = 1, blue = 1] = channels;
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  });

export const isDark = async (page: Page): Promise<boolean> =>
  (await backgroundLuminance(page)) < 0.2;

/** The text a person can read on the page, without what a stylesheet hides. */
export const shownText = (page: Page): Promise<string> =>
  page.evaluate(() => document.body.innerText);

export const CJK = /[⺀-鿿＀-￯]/u;

/** What the page's `<html lang>` says. */
export const htmlLang = (page: Page): Promise<string> =>
  page.evaluate(() => document.documentElement.lang);

export const STORAGE = {
  appearance: "davloom-appearance",
  language: "davloom-site-language",
} as const;

/** The top bar's navigation, its search button, and the rest of its controls, by role and name. */
export const bar = (page: Page, locale: Locale) => ({
  nav: page.getByRole("navigation", { name: COPY[locale]["brand.name"] }),
  search: page.getByRole("button", { name: COPY[locale]["search.trigger"] }),
  language: page.getByRole("button", { name: COPY[locale]["language.label"] }),
  theme: page.getByRole("button", { name: COPY[locale]["theme.toggle"] }),
  github: page.getByRole("link", { name: COPY[locale]["github.label"] }).first(),
  menu: page.getByRole("button", { name: COPY[locale]["nav.open"] }),
  closeMenu: page.getByRole("button", { name: COPY[locale]["nav.close"] }),
});

/**
 * A click on a pager card. The card's link is a 1px stretched link under the card's own text, so
 * a person's click lands on the card; Playwright's check that nothing covers the link would refuse.
 */
export const follow = (link: Locator) => link.click({ force: true });

/**
 * The sidebar of the documentation as markup, whether the window shows it or not: below the width
 * of the menu the page hides it, and the menu holds the same links.
 */
export const sidebarOf = (page: Page, locale: Locale) =>
  page.locator(`nav[aria-label="${COPY[locale]["nav.documentation"]}"]`).first();

/**
 * The sidebar a visitor can use: beside the page, or, on a phone, the menu that holds its links,
 * which this opens first. A move to another page closes the menu, so call it again after one.
 */
export const openSidebar = async (page: Page, locale: Locale) => {
  const size = page.viewportSize();
  if (size !== null && size.width <= PHONE_MAX) {
    const menu = bar(page, locale).menu;
    if (await menu.isVisible()) await menu.click();
    const panel = page.getByRole("dialog", { name: COPY[locale]["nav.menu"] });
    await panel.waitFor();
    return panel;
  }
  return page.getByRole("navigation", { name: COPY[locale]["nav.documentation"] }).first();
};
