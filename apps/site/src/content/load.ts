import { loadMathFor } from "@davloom/docs-engine/math";
import { loadMermaidFor } from "@davloom/docs-engine/mermaid";
import { localeOfPath, withoutLocale, type Locale } from "../i18n/locale";
import { loadSource } from "./docs";
import { fallsBackAfterLeave, watchingLeave } from "./leaving";
import { mermaidHost } from "./mermaid";
import { contentFile, nav, type DocPage } from "./nav";

/** An MDX page's script; nothing for a Markdown page. A page is MDX when its file is, in every language. */
const loadMdx = async (page: DocPage, locale: Locale): Promise<void> => {
  if (!page.file.endsWith(".mdx")) return;
  const { mdxPages } = await import("./pages");
  await mdxPages.load(contentFile(page.file, locale));
};

/**
 * What a route awaits before it renders a page of the documentation: KaTeX for a page with a
 * formula, the drawn Mermaid diagrams for a page with one, and an MDX page's script. On the server,
 * so the prerendered page is whole, and on a visit that starts in the browser.
 */
export const loadDocPage = async (page: DocPage, locale: Locale): Promise<void> => {
  const source = await loadSource(page, locale);
  await Promise.all([
    loadMathFor(source),
    loadMermaidFor(source, mermaidHost),
    loadMdx(page, locale),
  ]);
};

/**
 * The route's loader for a page of the documentation in the browser: `loadDocPage`, and when the
 * page's text cannot be fetched (the network dropped, or a deploy replaced the script), the whole
 * page from the server instead, which has it prerendered. A preload that fails only leaves the
 * text to load again on the move itself.
 */
export const loadDocRoute = async (
  page: DocPage,
  locale: Locale,
  {
    preload,
    href,
    signal,
  }: { readonly preload: boolean; readonly href: string; readonly signal?: AbortSignal },
): Promise<void> => {
  const load = () => watchingLeave(() => loadDocPage(page, locale));
  // Read anew each time: the reader may replace the move while it waits.
  const replaced = () => signal?.aborted === true;
  try {
    await load();
  } catch (error) {
    // A move the reader replaced with another one fails as it is: the router drops it, and the
    // page they moved to stays.
    if (typeof window === "undefined" || preload || replaced()) throw error;
    // While the browser may be leaving for another page the reader asked for, which cancelled this
    // load, the page loads again, or waits for the reader, before it takes over (leaving.ts).
    if (!(await fallsBackAfterLeave(load))) return;
    if (replaced()) throw error;
    // The browser leaves for the page itself: the move in this page waits for nothing else.
    window.location.assign(href);
    await new Promise<never>(() => undefined);
  }
};

/**
 * What the browser loads before React hydrates a prerendered page (the router's `hydrate`): the
 * page's own text, which the page renders from, and an MDX page's script, so its page hydrates at
 * once with the rest, not after it. A formula needs nothing: a hydrated page keeps the formulas the
 * server drew. The page shows its prerendered text meanwhile, so nothing moves on the screen.
 *
 * The text falls back to the page's `.md` file when its script cannot be fetched (docs.ts). When
 * neither comes, or an MDX page's script does not, this never settles: React then keeps the
 * prerendered page as it is, readable, with links that load each page from the server, and only
 * the parts that need the page's code (the search, the color mode and language menus, the copy
 * buttons) do nothing. A rejection here would have React drop the page and leave a blank window.
 */
export const loadForHydration = async (pathname: string): Promise<void> => {
  const page = nav.pageByPath(withoutLocale(pathname));
  if (page === undefined) return;
  const locale = localeOfPath(pathname);
  try {
    await Promise.all([loadSource(page, locale), loadMdx(page, locale)]);
  } catch {
    await new Promise<never>(() => undefined);
  }
};

/** A failed preload changes nothing: the move loads the same again. */
const ignore = (): undefined => undefined;

/**
 * Starts loading the text of the page a link goes to, and an MDX page's script, when a reader
 * points at the link or moves the focus to it, so a move to it does not wait for them. A link to
 * anything else, or a load that fails, does nothing: the move loads them again.
 */
export const preloadLink = (link: HTMLAnchorElement): void => {
  if (link.origin !== window.location.origin) return;
  const page = nav.pageByPath(withoutLocale(link.pathname));
  if (page === undefined) return;
  const locale = localeOfPath(link.pathname);
  loadSource(page, locale).catch(ignore);
  loadMdx(page, locale).catch(ignore);
};
