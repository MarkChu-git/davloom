import { loadMathFor } from "@davloom/docs-engine/math";
import { localeOfPath, withoutLocale, type Locale } from "../i18n/locale";
import { sourceOf } from "./docs";
import { contentFile, nav, type DocPage } from "./nav";

/** An MDX page's script; nothing for a Markdown page. A page is MDX when its file is, in every language. */
const loadMdx = async (page: DocPage, locale: Locale): Promise<void> => {
  if (!page.file.endsWith(".mdx")) return;
  const { mdxPages } = await import("./pages");
  await mdxPages.load(contentFile(page.file, locale));
};

/**
 * What a route awaits before it renders a page of the documentation: KaTeX for a page with a
 * formula, and an MDX page's script. On the server, so the prerendered page is whole, and on a visit
 * that starts in the browser.
 */
export const loadDocPage = async (page: DocPage, locale: Locale): Promise<void> => {
  await Promise.all([loadMathFor(sourceOf(page, locale)), loadMdx(page, locale)]);
};

/**
 * What the browser loads before React hydrates a prerendered page (the router's `hydrate`): an MDX
 * page's script, so its page hydrates at once with the rest, not after it. A formula needs nothing:
 * a hydrated page keeps the formulas the server drew.
 */
export const loadForHydration = async (pathname: string): Promise<void> => {
  const page = nav.pageByPath(withoutLocale(pathname));
  if (page !== undefined) await loadMdx(page, localeOfPath(pathname));
};
