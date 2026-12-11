// The languages of a site and the addresses they have: which language an address is in, an address
// in another language, the choice a reader made and the script that takes a reader to it. Pure
// functions of the site's list of languages; no React, no router.

/** One language a site is written in. */
export interface DocsLanguage<L extends string = string> {
  /** A BCP 47 tag: the value of `<html lang>` and of `Intl`'s locale, such as `en` or `zh-CN`. */
  readonly tag: L;
  /**
   * The first segment of the language's addresses: `zh` makes `/zh/docs`. The default language has
   * none (`""`), so its addresses are the plain ones, and exactly one language is without.
   */
  readonly segment: string;
  /** What the language calls itself, so a reader finds theirs whichever language the page shows. */
  readonly name: string;
  /** The language as Open Graph names it, `zh_CN`, for the card a shared link shows. */
  readonly ogLocale: string;
  /** The direction the language is written in: `<html dir>`. Default `ltr`. */
  readonly dir?: "ltr" | "rtl";
}

/** The languages of a site. */
export interface DocsLanguages<L extends string = string> {
  /** The language of the addresses with no segment, which a reader of no listed language gets. */
  readonly default: L;
  readonly list: readonly DocsLanguage<L>[];
  /** Where the choice of language is kept in the browser (`localStorage`). */
  readonly storageKey: string;
  /**
   * The language a page is shown in when its file has no translation in the language being read
   * (Fumadocs' `fallbackLanguage`). Default the default language; `null` makes a missing
   * translation an error.
   */
  readonly fallback?: L | null;
}

/** What `applyLanguage` needs to know of each language. */
export interface ScriptLanguage {
  readonly tag: string;
  readonly segment: string;
}

/**
 * Runs in <head> before <body> is parsed and takes a reader to the language they chose: the stored
 * choice first, and with none, the first language other than the default that the browser lists. A
 * reader who chose nothing and whose browser lists none of them stays on the page they opened, in
 * whatever language it is, so a link to a page in another language is never turned away. The
 * browser runs this function's source on its own, so it refers to nothing outside its body but the
 * browser's globals.
 */
export function applyLanguage(key: string, languages: readonly ScriptLanguage[]): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(key);
  } catch {
    // Without storage, only the browser's own languages decide.
  }
  const path = location.pathname;
  let here: ScriptLanguage | undefined;
  let fallback: ScriptLanguage | undefined;
  let wanted: ScriptLanguage | undefined;
  for (const language of languages) {
    if (language.segment === "") fallback = language;
    else if (path === "/" + language.segment || path.indexOf("/" + language.segment + "/") === 0) {
      here = language;
    }
    if (language.tag === stored) wanted = language;
  }
  if (wanted === undefined) {
    const preferred =
      navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language || ""];
    for (const language of languages) {
      if (language.segment === "") continue;
      const primary = (language.tag.split("-")[0] || "").toLowerCase();
      for (const tag of preferred) {
        const lower = tag.toLowerCase();
        if (lower === primary || lower.indexOf(primary + "-") === 0) wanted = wanted || language;
      }
    }
  }
  if (wanted === undefined || wanted === (here || fallback)) return;
  // One leading slash, never two: `/zh//host/x` must not become the address `//host/x`.
  const base =
    here === undefined ? path : "/" + path.slice(here.segment.length + 1).replace(/^[/\\]+/, "");
  const segment = wanted.segment;
  const target = segment === "" ? base : base === "/" ? "/" + segment : "/" + segment + base;
  location.replace(target + location.search + location.hash);
}

/** What a site's list of languages gives: the addresses of each language and the choice of one. */
export interface DocsLocales<L extends string = string> {
  /** The tags of the languages, in the order the site lists them. */
  readonly LOCALES: readonly L[];
  readonly DEFAULT_LOCALE: L;
  /** What each language calls itself. */
  readonly LANGUAGE_NAMES: Readonly<Record<L, string>>;
  /** Where the choice of language is kept, in this browser. */
  readonly LANGUAGE_STORAGE_KEY: string;
  /** The language the site has for a tag, or `undefined`: a tag typed in the address is not one. */
  readonly isLocale: (tag: string) => tag is L;
  /** The language an address is in: its first segment names it, the default language otherwise. */
  readonly localeOfPath: (pathname: string) => L;
  /** The language a route's `locale` parameter names; `undefined` for a segment no language has. */
  readonly localeOfSegment: (segment: string | undefined) => L | undefined;
  /** An address without its language segment: `/zh/docs` is `/docs`, and `/zh` is `/`. */
  readonly withoutLocale: (pathname: string) => string;
  /** The address of a path in a language: `/docs` for the default, `/zh/docs` for the other. */
  readonly withLocale: (path: string, locale: L) => string;
  /** The language as Open Graph names it. */
  readonly ogLocaleOf: (locale: L) => string;
  /** The direction a language is written in, for `<html dir>`. */
  readonly dirOf: (locale: L) => "ltr" | "rtl";
  /** The language a page without a translation is shown in, or `null` for none. */
  readonly FALLBACK_LOCALE: L | null;
  /** Keeps the language a reader chose in this browser, where the first-paint script reads it. */
  readonly rememberLanguage: (locale: string) => void;
  /** The inline script of every page. */
  readonly LANGUAGE_SCRIPT: string;
}

/** The languages of a site, checked, with the functions that map addresses to them. */
export const createLocales = <L extends string>(config: DocsLanguages<L>): DocsLocales<L> => {
  const { list } = config;
  const tags = new Set<string>();
  const segments = new Set<string>();
  for (const language of list) {
    if (tags.has(language.tag)) throw new Error(`The language ${language.tag} is listed twice`);
    tags.add(language.tag);
    if (
      language.segment !== "" &&
      (language.segment.includes("/") || segments.has(language.segment))
    ) {
      throw new Error(
        `The segment "${language.segment}" of ${language.tag} cannot name a language`,
      );
    }
    segments.add(language.segment);
  }
  const fallback = list.find((language) => language.tag === config.default);
  if (fallback === undefined || fallback.segment !== "") {
    throw new Error("The default language must be listed, with no segment");
  }
  if (list.filter((language) => language.segment === "").length !== 1) {
    throw new Error("Exactly one language has no segment: the default one");
  }
  const fallbackLocale = config.fallback === undefined ? config.default : config.fallback;
  if (fallbackLocale !== null && !tags.has(fallbackLocale)) {
    throw new Error(`The fallback language ${fallbackLocale} is not listed`);
  }

  const LOCALES = list.map((language) => language.tag);
  const named = list.filter((language) => language.segment !== "");
  const languageOfPath = (pathname: string): DocsLanguage<L> =>
    named.find(
      (language) =>
        pathname === `/${language.segment}` || pathname.startsWith(`/${language.segment}/`),
    ) ?? fallback;
  const languageOf = (locale: L): DocsLanguage<L> =>
    list.find((language) => language.tag === locale) ?? fallback;

  const withoutLocale = (pathname: string): string => {
    const { segment } = languageOfPath(pathname);
    if (segment === "") return pathname;
    // `/zh//host/x` is no address on another host: leading slashes collapse to one.
    return "/" + pathname.slice(segment.length + 1).replace(/^[/\\]+/, "");
  };

  const withLocale = (path: string, locale: L): string => {
    const { segment } = languageOf(locale);
    if (segment === "") return path;
    return path === "/" ? `/${segment}` : `/${segment}${path}`;
  };

  const isLocale = (tag: string): tag is L => tags.has(tag);

  return {
    LOCALES,
    DEFAULT_LOCALE: config.default,
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- an entry for each tag of the list is each key of L
    LANGUAGE_NAMES: Object.fromEntries(
      list.map((language) => [language.tag, language.name]),
    ) as Record<L, string>,
    LANGUAGE_STORAGE_KEY: config.storageKey,
    isLocale,
    localeOfPath: (pathname) => languageOfPath(pathname).tag,
    localeOfSegment: (segment) =>
      segment === undefined
        ? config.default
        : named.find((language) => language.segment === segment)?.tag,
    withoutLocale,
    withLocale,
    ogLocaleOf: (locale) => languageOf(locale).ogLocale,
    dirOf: (locale) => languageOf(locale).dir ?? "ltr",
    FALLBACK_LOCALE: fallbackLocale,
    rememberLanguage: (locale) => {
      if (!isLocale(locale)) return;
      try {
        localStorage.setItem(config.storageKey, locale);
      } catch {
        // Without storage, as in a private window, the choice lasts as long as the page's address.
      }
    },
    LANGUAGE_SCRIPT: `try{(${applyLanguage.toString()})(${JSON.stringify(config.storageKey)},${JSON.stringify(
      list.map(({ tag, segment }) => ({ tag, segment })),
    )})}catch(e){}`,
  };
};
