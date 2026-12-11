import { createDocsContent, type DocsPageMeta } from "@davloom/docs-engine/content";
import type { Locale } from "../i18n/locale";
import { staysAfterLeave, watchingLeave } from "./leaving";
import { nav, pageBySlug, docPath } from "./nav";

// The Markdown files the navigation names (see nav.ts), by their path from the repository root.
// The glob lists them instead of taking all of docs/, so the notes that no page shows (CI, findings,
// release notes) ship in no script. The engine's MDX plugin (vite.config.ts) gives each with its
// includes taken in and its frontmatter as its header, so the files a page includes (`_includes/`)
// ship in no script of their own.
//
// Every page ships what it needs to know of every file (`?docmeta`: title, heading anchors, links),
// which is small; a file's text (`?markdown`) is a script of its own, which a page loads only when
// it shows that file: the route's loader on the server and on a move, the router's `hydrate`
// before a prerendered page hydrates (load.ts). The prerendered pages hold their text, so a
// reader without scripts gets every page whole.
const meta = import.meta.glob<DocsPageMeta>(
  [
    "../../../../docs/{api,security,i18n}.md",
    "../../../../docs/deployment/*.md",
    "../../../../docs/architecture/overview.md",
    "../../content/**/*.md",
    "!../../content/**/_includes/**",
    "../../content/**/*.mdx",
  ],
  { query: "?docmeta", import: "default", eager: true },
);

const load = import.meta.glob<string>(
  [
    "../../../../docs/{api,security,i18n}.md",
    "../../../../docs/deployment/*.md",
    "../../../../docs/architecture/overview.md",
    "../../content/**/*.md",
    "!../../content/**/_includes/**",
    "../../content/**/*.mdx",
  ],
  { query: "?markdown", import: "default" },
);

declare const DAVLOOM_DOC_DATES: Readonly<Record<string, string>> | undefined;

/** A file's path from the repository root, from its path from this module. */
const fromRoot = (path: string): string =>
  path.replace(/^(\.\.\/)+docs\//, "docs/").replace(/^\.\.\/\.\.\/content\//, "apps/site/content/");

const byRoot = <T>(files: Readonly<Record<string, T>>): Record<string, T> =>
  Object.fromEntries(Object.entries(files).map(([path, value]) => [fromRoot(path), value]));

/** The address of each file's `.md` copy, which the build writes with the same text. */
const markdownFiles = new Map(
  nav.locales.LOCALES.flatMap((locale) =>
    nav.pages.map((page) => [nav.contentFile(page.file, locale), nav.markdownPath(page, locale)]),
  ),
);

/**
 * Each file's loader, with the file's `.md` copy as the way back when its script cannot be fetched:
 * a browser that failed to import a script keeps that failure for the page (Chromium does), so
 * asking for the same script again gets nothing, while the `.md` file is another address with the
 * same text. On the server there is only the script.
 */
export const withMarkdownFiles = (
  loaders: Readonly<Record<string, () => Promise<string>>>,
): Record<string, () => Promise<string>> =>
  Object.fromEntries(
    Object.entries(loaders).map(([file, loadScript]) => [
      file,
      () =>
        watchingLeave(loadScript).catch(async (error: unknown) => {
          const address = markdownFiles.get(file);
          if (typeof window === "undefined" || address === undefined) throw error;
          // A script the browser cancelled because the page is going away needs no way back.
          if (!(await staysAfterLeave())) throw error;
          const response = await fetch(address);
          if (!response.ok) throw error;
          return response.text();
        }),
    ]),
  );

const content = createDocsContent(nav, {
  meta: byRoot(meta),
  load: withMarkdownFiles(byRoot(load)),
  // The date of the last commit of each file, which the build looks up (vite.config.ts); there is
  // none where it was not, such as in the unit tests.
  updated: (file) =>
    typeof DAVLOOM_DOC_DATES === "undefined" ? undefined : DAVLOOM_DOC_DATES[file],
});

/**
 * The Markdown of a page in a language, once `loadSource` has loaded it. A page the navigation lists
 * always has its file in each.
 */
export const sourceOf = content.sourceOf;

/** Loads the Markdown of a page in a language; a load that failed is tried again by the next call. */
export const loadSource = content.loadSource;

/** Whether the Markdown of a page in a language has loaded. */
export const hasSource = content.hasSource;

/** Loads the Markdown of every page in every language, for what reads them all (the search). */
export const loadAllSources = content.loadAllSources;

/** A page's links in a language, which every page knows without loading the page's text. */
export const linksOf = content.linksOf;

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
