import { headingsOf } from "@davloom/docs-engine/headings";
import type { Locale } from "../i18n/locale";
import { contentFile, DOC_PAGES, docPath, pageBySlug, type AnchorOf, type DocPage } from "./nav";

// The Markdown files the navigation names (see nav.ts), by their path from the repository root.
// They are read at build time, so the prerendered pages hold their text and the browser fetches
// none. The glob lists them instead of taking all of docs/, so the notes that no page shows (CI,
// findings, release notes) do not ship in the script of every visit.
const sources = import.meta.glob<string>(
  [
    "../../../../docs/{api,security,i18n}.md",
    "../../../../docs/deployment/*.md",
    "../../../../docs/architecture/overview.md",
    "../../content/**/*.md",
  ],
  { query: "?raw", import: "default", eager: true },
);

const byFile = new Map(
  Object.entries(sources).map(([path, text]) => [
    path
      .replace(/^(\.\.\/)+docs\//, "docs/")
      .replace(/^\.\.\/\.\.\/content\//, "apps/site/content/"),
    text,
  ]),
);

/** The Markdown of a page in a language. A page the navigation lists always has its file in each. */
export const sourceOf = (page: DocPage, locale: Locale = "en"): string => {
  const file = contentFile(page.file, locale);
  const text = byFile.get(file);
  if (text === undefined) throw new Error(`The documentation has no file ${file}`);
  return text;
};

/** The page's own title: its first heading. */
export const titleOf = (page: DocPage, locale: Locale = "en"): string =>
  /^#\s+(.+)$/m.exec(sourceOf(page, locale))?.[1]?.trim() ?? page.label;

export const allSources = (locale: Locale = "en"): readonly (readonly [DocPage, string])[] =>
  DOC_PAGES.map((page) => [page, sourceOf(page, locale)] as const);

/**
 * The anchor a heading has in the language a reader moves to, given the one it has in theirs. A
 * translation keeps the headings in the English order, so the heading at the same place is the
 * one. An anchor that matches no heading is left as it is.
 */
export const anchorAcross = (page: DocPage, from: Locale, to: Locale, fragment: string): string => {
  if (from === to) return fragment;
  const index = headingsOf(sourceOf(page, from)).findIndex((heading) => heading.id === fragment);
  return headingsOf(sourceOf(page, to))[index]?.id ?? fragment;
};

/**
 * The fragment a page keeps in its address once it is shown in `locale`. The script in <head> moves
 * a reader to the page of their language and leaves the fragment as it was, but a heading's anchor
 * differs between the languages: a fragment the page has stays, one that names a heading of the
 * other language's page becomes the anchor of the heading at the same place, and any other goes.
 * `exists` tells whether the page has an element with an id. A page with no heading list (`page`
 * undefined) has no other language's anchors to map.
 */
export const settledFragment = (
  page: DocPage | undefined,
  locale: Locale,
  fragment: string,
  exists: (id: string) => boolean,
): string => {
  if (fragment === "" || exists(fragment)) return fragment;
  const other: Locale = locale === "en" ? "zh-CN" : "en";
  const mapped = page === undefined ? fragment : anchorAcross(page, other, locale, fragment);
  return exists(mapped) ? mapped : "";
};

/** The anchor a heading of a page has in a language, given the anchor it has in English. */
export const anchorIn =
  (locale: Locale): AnchorOf =>
  (page, fragment) =>
    anchorAcross(page, "en", locale, fragment);

/** Where the Management API page lists the error codes, in a language. */
export const errorCodesHref = (locale: Locale): string => {
  const page = pageBySlug("api");
  if (page === undefined) throw new Error("The documentation has no Management API page");
  return `${docPath(page, locale)}#${anchorIn(locale)(page, "errors")}`;
};

declare const DAVLOOM_DOC_DATES: Readonly<Record<string, string>> | undefined;

/**
 * When a page's file last changed, as the date of its last commit, which the build looks up
 * (vite.config.ts). `undefined` where there is none, such as in the unit tests.
 */
export const lastUpdated = (page: DocPage, locale: Locale = "en"): string | undefined =>
  typeof DAVLOOM_DOC_DATES === "undefined"
    ? undefined
    : DAVLOOM_DOC_DATES[contentFile(page.file, locale)];
