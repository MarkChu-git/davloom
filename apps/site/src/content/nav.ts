import { createSiteNav, type AnchorOf, type SitePage } from "@davloom/docs-engine/site";
import { REPOSITORY_URL, SITE_URL, site } from "../site";

// What the documentation holds and in which order: the site's list of pages (site.ts) read by the
// engine. Pure data and pure functions: vite.config.ts imports this file to know which pages to
// prerender, so it reads no file and uses no Vite feature.

export { REPOSITORY_URL, SITE_URL };
export type DocPage = SitePage;
export type { AnchorOf };

/** The navigation of the site: its pages, their addresses and the links between them. */
export const nav = createSiteNav(site);

/** The sentence a locale has for a page, or the page's own English one. */
export const pageText = nav.pageText;

/** The title a locale has for a group of pages, or its own English one. */
export const groupTitle = nav.groupTitle;

export const DOC_GROUPS = nav.groups;
export const DOC_PAGES = nav.pages;

/** The address of a page, in a language. */
export const docPath = nav.docPath;

/** Where the Markdown of a page is served, in a language: `/docs.md`, `/zh/docs/quickstart.md`. */
export const markdownPath = nav.markdownPath;

/** The address of a page without a language: `/docs` and `/docs/quickstart`. */
export const basePath = nav.basePath;

/**
 * The file that holds a page's text in a language. English is the page's own file. A Chinese file
 * has the same path below apps/site/content/zh-CN, so docs/api.md is read as
 * apps/site/content/zh-CN/docs/api.md and apps/site/content/intro.md as
 * apps/site/content/zh-CN/intro.md. The documents under docs/ stay English, as the project's rules
 * say; their translations are site content.
 */
export const contentFile = nav.contentFile;

/** The page at an address below /docs: `""` and `"quickstart"` for /docs and /docs/quickstart. */
export const pageBySlug = nav.pageBySlug;

/** Every address the site prerenders in each language, the landing page and the documentation. */
export const PRERENDERED_PATHS = nav.prerenderedPaths;

/**
 * The address of the page that maps the links between the pages, without a language: below the
 * documentation, at an address no page of the navigation has.
 */
export const GRAPH_PATH = `${nav.site.docsBase}/graph`;

/** The map's address in each language, which the build prerenders beside `PRERENDERED_PATHS`. */
export const GRAPH_PATHS = nav.locales.LOCALES.map((locale) =>
  nav.locales.withLocale(GRAPH_PATH, locale),
);

/** The page before and the page after one, in the order of the sidebar. */
export const neighbours = nav.neighbours;

/** The group a page is listed under. */
export const groupOf = nav.groupOf;

/** The steps of the trail above a page: its group, the folders it is in and, if asked, itself. */
export const trailOf = nav.trailOf;

/**
 * Where a link of a Markdown file goes on the site. A link to another page of the documentation
 * becomes that page's address, keeping its anchor. Any other link to a file of the repository,
 * such as a source file or CLAUDE.md, goes to that file on GitHub. Addresses with a scheme, and
 * anchors in the same page, stay as they are.
 */
export const resolveLink = nav.resolveLink;

/**
 * The Markdown of a file with the destination of each of its links resolved by `resolveLink`, so
 * the renderer needs no knowledge of where the file lives. Code, fenced or inline, is left alone.
 */
export const rewriteLinks = nav.rewriteLinks;

/** Where a page's file is on GitHub, for the "Edit this page" link. */
export const editUrl = nav.editUrl;

/** Where a reader reports a problem with a page: a new issue that names the page and its address. */
export const feedbackUrl = nav.feedbackUrl;

/** Where a reader asks an assistant about a page: it opens with a prompt that names the page. */
export const assistantUrl = nav.assistantUrl;
