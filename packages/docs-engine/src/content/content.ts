import type { DocsLanguageChoice, FragmentRequest } from "../chrome/host";
import { headingsOf } from "../markdown/headings";
import type { SitePage } from "../site/config";
import type { AnchorOf, SiteNav } from "../site/nav";

// The Markdown of a site's pages and what is derived from it: a page's title, where a heading's
// anchor goes in another language, and the same page in each language. The host reads the files
// (with `import.meta.glob`, with `fs`, with a fetch) and gives them here, so this module uses no
// bundler feature.

/** What a host gives `createDocsContent`. */
export interface DocsContentConfig {
  /**
   * The Markdown of each file, by the path `nav.contentFile` names it with, as a page reads it:
   * with its includes taken in and its frontmatter as its header. The `?markdown` query of the
   * `docsMdx` plugin gives a file that way at build time; a host that reads files itself passes
   * them through `pageSourceFromDisk`, or `expandIncludes` and `withFrontmatter`.
   */
  readonly sources: Readonly<Record<string, string>>;
  /**
   * When a file last changed, as an ISO date, or `undefined` where that is not known. A page shows
   * it as "last updated".
   */
  readonly updated?: (file: string) => string | undefined;
}

/** The Markdown of a site and what is derived from it; `createDocsContent` makes it. */
export interface DocsContent<L extends string = string> {
  /**
   * The Markdown of a page in a language. A page whose file has no translation in it is read in the
   * site's fallback language (`languages.fallback`); with none, that is an error.
   */
  readonly sourceOf: (page: SitePage, locale?: L) => string;
  /**
   * The language a page is shown in when it is read in `locale`: `locale` itself, or the fallback
   * language for a page with no translation in it.
   */
  readonly shownLocale: (page: SitePage, locale?: L) => L;
  /** The page's own title: its first heading, or its label when it has none. */
  readonly titleOf: (page: SitePage, locale?: L) => string;
  /** Every page with its Markdown in a language, in the order of the sidebar. */
  readonly allSources: (locale?: L) => readonly (readonly [SitePage, string])[];
  /**
   * The anchor a heading has in the language a reader moves to, given the one it has in theirs. A
   * translation keeps the headings in the default language's order, so the heading at the same
   * place is the one. An anchor that matches no heading is left as it is.
   */
  readonly anchorAcross: (page: SitePage, from: L, to: L, fragment: string) => string;
  /** The anchor a heading of a page has in a language, given the anchor it has in the default one. */
  readonly anchorIn: (locale: L) => AnchorOf;
  /**
   * The fragment a page keeps in its address once it is shown in `locale`. The script in <head>
   * moves a reader to the page of their language and leaves the fragment as it was, but a heading's
   * anchor differs between the languages: a fragment the page has stays, one that names a heading of
   * another language's page becomes the anchor of the heading at the same place, and any other
   * goes. `exists` tells whether the page has an element with an id. A page with no heading list
   * (`page` undefined) has no other language's anchors to map.
   */
  readonly settledFragment: (
    page: SitePage | undefined,
    locale: L,
    fragment: string,
    exists: (id: string) => boolean,
  ) => string;
  /** `settledFragment` for what the chrome's host is asked: the page is found from the address. */
  readonly settleFragment: (request: FragmentRequest) => string;
  /** The languages a page at an address can be read in, with its address and fragment in each. */
  readonly languageChoices: (pathname: string, fragment: string) => readonly DocsLanguageChoice[];
  /** When a page's file last changed, or `undefined` where that is not known. */
  readonly lastUpdated: (page: SitePage, locale?: L) => string | undefined;
}

const isBreak = (ch: string | undefined): boolean =>
  ch === "\n" || ch === "\r" || ch === "\u2028" || ch === "\u2029";

const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch);

/**
 * The first line that is a level 1 heading (`# Title`), trimmed, or `undefined` when the text has
 * none. A heading is a `#` at the start of a line, then spaces, then text up to the line's end,
 * and a line break counts as a space, so `#` alone on a line takes the line after it, as the
 * regular expression `/^#\s+(.+)$/m` this replaces did. Read by hand: with `\s+` and `.+`
 * side by side, that expression could take time that grows with the square of the line.
 */
export const firstHeading = (text: string): string | undefined => {
  for (let at = text.indexOf("#"); at !== -1; at = text.indexOf("#", at + 1)) {
    if (at !== 0 && !isBreak(text[at - 1])) continue;
    let from = at + 1;
    while (isSpace(text[from])) from++;
    // At least one space after the `#`, and then the heading begins at the first character that is
    // no space. Spaces that run to the end of the text leave the heading its last character that
    // is no line break, if the spaces before it are at least one.
    if (from === at + 1) continue;
    if (from === text.length) {
      from--;
      while (from > at + 1 && isBreak(text[from])) from--;
      if (from === at + 1) continue;
    }
    let end = from;
    while (end < text.length && !isBreak(text[end])) end++;
    return text.slice(from, end).trim();
  }
  return undefined;
};

/** A site's Markdown, read through the host's sources. */
export const createDocsContent = <L extends string>(
  nav: SiteNav<L>,
  config: DocsContentConfig,
): DocsContent<L> => {
  const {
    LOCALES,
    DEFAULT_LOCALE,
    LANGUAGE_NAMES,
    withLocale,
    withoutLocale,
    localeOfPath,
    isLocale,
  } = nav.locales;
  const byFile = new Map(Object.entries(config.sources));

  const { FALLBACK_LOCALE } = nav.locales;

  /** The language a page is shown in when read in `locale`, and its Markdown there. */
  const resolve = (page: SitePage, locale: L): { readonly locale: L; readonly text: string } => {
    const file = nav.contentFile(page.file, locale);
    const own = byFile.get(file);
    if (own !== undefined) return { locale, text: own };
    if (FALLBACK_LOCALE !== null && FALLBACK_LOCALE !== locale) {
      const text = byFile.get(nav.contentFile(page.file, FALLBACK_LOCALE));
      if (text !== undefined) return { locale: FALLBACK_LOCALE, text };
    }
    throw new Error(`The documentation has no file ${file}`);
  };

  const shownLocale = (page: SitePage, locale: L = DEFAULT_LOCALE): L =>
    resolve(page, locale).locale;

  const sourceOf = (page: SitePage, locale: L = DEFAULT_LOCALE): string =>
    resolve(page, locale).text;

  const titleOf = (page: SitePage, locale: L = DEFAULT_LOCALE): string =>
    // Its text as `headingsOf` reads it: marks, code ticks and backslash escapes taken out, so a
    // title from frontmatter such as `Using <Tabs>` is the page's title as it was written.
    headingsOf(sourceOf(page, locale)).find((heading) => heading.level === 1)?.text ?? page.label;

  const allSources = (locale: L = DEFAULT_LOCALE): readonly (readonly [SitePage, string])[] =>
    nav.pages.map((page) => [page, sourceOf(page, locale)] as const);

  const anchorAcross = (page: SitePage, from: L, to: L, fragment: string): string => {
    // A heading is found by its anchor, or by the one it had before anchors kept every script.
    const index = headingsOf(sourceOf(page, from)).findIndex(
      (heading) => heading.id === fragment || heading.legacyId === fragment,
    );
    return index === -1 ? fragment : (headingsOf(sourceOf(page, to))[index]?.id ?? fragment);
  };

  const anchorIn =
    (locale: L): AnchorOf =>
    (page, fragment) =>
      anchorAcross(page, DEFAULT_LOCALE, locale, fragment);

  const settledFragment = (
    page: SitePage | undefined,
    locale: L,
    fragment: string,
    exists: (id: string) => boolean,
  ): string => {
    if (fragment === "" || exists(fragment)) return fragment;
    // The page's own language first: a fragment may name a heading by the anchor it had before.
    for (const other of [locale, ...LOCALES.filter((candidate) => candidate !== locale)]) {
      const mapped = page === undefined ? fragment : anchorAcross(page, other, locale, fragment);
      if (exists(mapped)) return mapped;
    }
    return "";
  };

  const settleFragment = ({ locale, pathname, fragment, exists }: FragmentRequest): string =>
    settledFragment(
      nav.pageByPath(withoutLocale(pathname)),
      isLocale(locale) ? locale : DEFAULT_LOCALE,
      fragment,
      exists,
    );

  const languageChoices = (pathname: string, fragment: string): readonly DocsLanguageChoice[] => {
    const locale = localeOfPath(pathname);
    const base = withoutLocale(pathname);
    const page = nav.pageByPath(base);
    // A heading's anchor comes from its text, so it differs between the languages of a page.
    return LOCALES.map((choice) => {
      const hash =
        fragment === ""
          ? ""
          : `#${page === undefined ? fragment : anchorAcross(page, locale, choice, fragment)}`;
      return {
        locale: choice,
        name: LANGUAGE_NAMES[choice],
        href: `${withLocale(base, choice)}${hash}`,
      };
    });
  };

  const lastUpdated = (page: SitePage, locale: L = DEFAULT_LOCALE): string | undefined =>
    config.updated?.(nav.contentFile(page.file, shownLocale(page, locale)));

  return {
    sourceOf,
    shownLocale,
    titleOf,
    allSources,
    anchorAcross,
    anchorIn,
    settledFragment,
    settleFragment,
    languageChoices,
    lastUpdated,
  };
};
