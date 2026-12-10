import { createDocsContent } from "@davloom/docs-engine/content";
import type { Locale } from "../i18n/locale";
import { nav, pageBySlug, docPath } from "./nav";

// The Markdown files the navigation names (see nav.ts), by their path from the repository root.
// They are read at build time, so the prerendered pages hold their text and the browser fetches
// none. The glob lists them instead of taking all of docs/, so the notes that no page shows (CI,
// findings, release notes) do not ship in the script of every visit. The engine's MDX plugin
// (vite.config.ts) gives each with its includes taken in and its frontmatter as its header, so the
// files a page includes (`_includes/`) ship in no script of their own.
const sources = import.meta.glob<string>(
  [
    "../../../../docs/{api,security,i18n}.md",
    "../../../../docs/deployment/*.md",
    "../../../../docs/architecture/overview.md",
    "../../content/**/*.md",
    "!../../content/**/_includes/**",
  ],
  { query: "?markdown", import: "default", eager: true },
);

// The Markdown of the pages written in MDX, which the engine's MDX plugin makes (vite.config.ts),
// for everything a Markdown page's text is read for. Their scripts are in pages.ts.
const mdxSources = import.meta.glob<string>("../../content/**/*.mdx", {
  query: "?markdown",
  import: "default",
  eager: true,
});

declare const DAVLOOM_DOC_DATES: Readonly<Record<string, string>> | undefined;

/** A file's path from the repository root, from its path from this module. */
const fromRoot = (path: string): string =>
  path.replace(/^(\.\.\/)+docs\//, "docs/").replace(/^\.\.\/\.\.\/content\//, "apps/site/content/");

const byRoot = <T>(files: Readonly<Record<string, T>>): Record<string, T> =>
  Object.fromEntries(Object.entries(files).map(([path, value]) => [fromRoot(path), value]));

const content = createDocsContent(nav, {
  sources: { ...byRoot(sources), ...byRoot(mdxSources) },
  // The date of the last commit of each file, which the build looks up (vite.config.ts); there is
  // none where it was not, such as in the unit tests.
  updated: (file) =>
    typeof DAVLOOM_DOC_DATES === "undefined" ? undefined : DAVLOOM_DOC_DATES[file],
});

/** The Markdown of a page in a language. A page the navigation lists always has its file in each. */
export const sourceOf = content.sourceOf;

/** The page's own title: its first heading. */
export const titleOf = content.titleOf;

export const allSources = content.allSources;

/**
 * The anchor a heading has in the language a reader moves to, given the one it has in theirs. A
 * translation keeps the headings in the English order, so the heading at the same place is the
 * one. An anchor that matches no heading is left as it is.
 */
export const anchorAcross = content.anchorAcross;

/**
 * The fragment a page keeps in its address once it is shown in `locale`: a fragment the page has
 * stays, one that names a heading of the other language's page becomes the anchor of the heading at
 * the same place, and any other goes. `exists` tells whether the page has an element with an id.
 */
export const settledFragment = content.settledFragment;

/** The anchor a heading of a page has in a language, given the anchor it has in English. */
export const anchorIn = content.anchorIn;

/** The languages a page can be read in, with its address and anchor in each. */
export const languageChoices = content.languageChoices;

/** The fragment the page at an address keeps once shown in a language, for the chrome's host. */
export const settleFragment = content.settleFragment;

/** Where the Management API page lists the error codes, in a language. */
export const errorCodesHref = (locale: Locale): string => {
  const page = pageBySlug("api");
  if (page === undefined) throw new Error("The documentation has no Management API page");
  return `${docPath(page, locale)}#${anchorIn(locale)(page, "errors")}`;
};

/**
 * When a page's file last changed, as the date of its last commit, which the build looks up
 * (vite.config.ts). `undefined` where there is none, such as in the unit tests.
 */
export const lastUpdated = content.lastUpdated;
