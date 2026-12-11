import type { DocsLanguageChoice, FragmentRequest } from "../chrome/host";
import { docsPageMeta, type DocsPageMeta } from "./meta";

export { docsPageMeta, type DocsPageMeta };
import type { SitePage } from "../site/config";
import type { AnchorOf, SiteNav } from "../site/nav";

// The Markdown of a site's pages and what is derived from it: a page's title, where a heading's
// anchor goes in another language, and the same page in each language. The host reads the files
// (with `import.meta.glob`, with `fs`, with a fetch) and gives them here, so this module uses no
// bundler feature: all of them at once, or what each page needs to know of every file (`meta`) and
// a way to load a file's text when a page shows it (`load`).

/** What a host gives `createDocsContent`. */
export interface DocsContentConfig {
  /**
   * The Markdown of each file, by the path `nav.contentFile` names it with, as a page reads it:
   * with its includes taken in and its frontmatter as its header. The `?markdown` query of the
   * `docsMdx` plugin gives a file that way at build time; a host that reads files itself passes
   * them through `pageSourceFromDisk`, or `expandIncludes` and `withFrontmatter`. A host that loads
   * a page's text only when the page is shown gives `meta` and `load` instead.
   */
  readonly sources?: Readonly<Record<string, string>>;
  /**
   * What every page needs to know of each file without its text, by the same paths: a title,
   * heading anchors and links (`docsPageMeta`). A file with none here has them read from its text.
   */
  readonly meta?: Readonly<Record<string, DocsPageMeta>>;
  /**
   * The text of each file on demand, by the same paths: `import.meta.glob(..., { query:
   * "?markdown", import: "default" })` without `eager`. `sourceOf` gives a file's text once
   * `loadSource` has loaded it.
   */
  readonly load?: Readonly<Record<string, () => Promise<string>>>;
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
   * Loads the Markdown of a page in a language, which `sourceOf` then gives. A load that fails is
   * tried again on the next call. Resolves at once for text the host gave in `sources`.
   */
  readonly loadSource: (page: SitePage, locale?: L) => Promise<string>;
  /** Whether `sourceOf` can give the page's Markdown in a language now. */
  readonly hasSource: (page: SitePage, locale?: L) => boolean;
  /** Loads the Markdown of every page in each language, for `allSources`. */
  readonly loadAllSources: () => Promise<void>;
  /** A page's links in a language, as `linkDestinations` reads them from its Markdown. */
  readonly linksOf: (page: SitePage, locale?: L) => readonly string[];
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
  // The text of each file: what the host gave, and what has loaded since.
  const texts = new Map(Object.entries(config.sources ?? {}));
  const loading = new Map<string, Promise<string>>();
  const metas = new Map(Object.entries(config.meta ?? {}));
  const loaders = config.load ?? {};
  const has = (file: string): boolean =>
    texts.has(file) || metas.has(file) || Object.hasOwn(loaders, file);

  const { FALLBACK_LOCALE } = nav.locales;

  /** The language a page is shown in when read in `locale`, and the file it is read from there. */
  const resolve = (page: SitePage, locale: L): { readonly locale: L; readonly file: string } => {
    const file = nav.contentFile(page.file, locale);
    if (has(file)) return { locale, file };
    if (FALLBACK_LOCALE !== null && FALLBACK_LOCALE !== locale) {
      const fallback = nav.contentFile(page.file, FALLBACK_LOCALE);
      if (has(fallback)) return { locale: FALLBACK_LOCALE, file: fallback };
    }
    throw new Error(`The documentation has no file ${file}`);
  };

  const shownLocale = (page: SitePage, locale: L = DEFAULT_LOCALE): L =>
    resolve(page, locale).locale;

  const sourceOf = (page: SitePage, locale: L = DEFAULT_LOCALE): string => {
    const { file } = resolve(page, locale);
    const text = texts.get(file);
    if (text === undefined) {
      throw new Error(`The Markdown of ${file} has not loaded: await loadSource for it first`);
    }
    return text;
  };

  const hasSource = (page: SitePage, locale: L = DEFAULT_LOCALE): boolean =>
    texts.has(resolve(page, locale).file);

  const loadFile = (file: string): Promise<string> => {
    const text = texts.get(file);
    if (text !== undefined) return Promise.resolve(text);
    const known = loading.get(file);
    if (known !== undefined) return known;
    const load = loaders[file];
    if (load === undefined) {
      return Promise.reject(new Error(`The documentation cannot load the file ${file}`));
    }
    const started = load().then((loaded) => {
      texts.set(file, loaded);
      return loaded;
    });
    loading.set(file, started);
    // A load that failed is tried again by the next call.
    started.catch(() => loading.delete(file));
    return started;
  };

  const loadSource = (page: SitePage, locale: L = DEFAULT_LOCALE): Promise<string> =>
    loadFile(resolve(page, locale).file);

  const loadAllSources = async (): Promise<void> => {
    await Promise.all(
      LOCALES.flatMap((locale) => nav.pages.map((page) => loadSource(page, locale))),
    );
  };

  /** What every page knows of a file: given by the host, or read once from its text. */
  const metaOf = (page: SitePage, locale: L): DocsPageMeta => {
    const { file } = resolve(page, locale);
    const known = metas.get(file);
    if (known !== undefined) return known;
    const read = docsPageMeta(sourceOf(page, locale));
    metas.set(file, read);
    return read;
  };

  const titleOf = (page: SitePage, locale: L = DEFAULT_LOCALE): string =>
    // Its text as `headingsOf` reads it: marks, code ticks and backslash escapes taken out, so a
    // title from frontmatter such as `Using <Tabs>` is the page's title as it was written.
    metaOf(page, locale).title ?? page.label;

  const allSources = (locale: L = DEFAULT_LOCALE): readonly (readonly [SitePage, string])[] =>
    nav.pages.map((page) => [page, sourceOf(page, locale)] as const);

  const linksOf = (page: SitePage, locale: L = DEFAULT_LOCALE): readonly string[] =>
    metaOf(page, locale).links;

  const anchorAcross = (page: SitePage, from: L, to: L, fragment: string): string => {
    // A heading is found by its anchor, or by the one it had before anchors kept every script.
    const index = metaOf(page, from).anchors.findIndex(
      ([id, legacyId]) => id === fragment || legacyId === fragment,
    );
    return index === -1 ? fragment : (metaOf(page, to).anchors[index]?.[0] ?? fragment);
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
    loadSource,
    hasSource,
    loadAllSources,
    linksOf,
    anchorAcross,
    anchorIn,
    settledFragment,
    settleFragment,
    languageChoices,
    lastUpdated,
  };
};
