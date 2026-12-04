/** The site's two languages, as BCP 47 tags: the value of <html lang> and of Intl's locale. */
export type Locale = "en" | "zh-CN";

export const LOCALES: readonly Locale[] = ["en", "zh-CN"];

export const DEFAULT_LOCALE: Locale = "en";

/** What a language calls itself, so a reader finds theirs whichever language the page shows. */
export const LANGUAGE_NAMES: Readonly<Record<Locale, string>> = {
  en: "English",
  "zh-CN": "简体中文",
};

/** Where the choice of language is kept, in this browser. */
export const LANGUAGE_STORAGE_KEY = "davloom-site-language";

export const isLocale = (value: unknown): value is Locale => value === "en" || value === "zh-CN";

// The default language has no segment in its addresses: /docs is English and /zh/docs is Chinese.
const SEGMENTS: Readonly<Record<Locale, string>> = { en: "", "zh-CN": "zh" };

/** The language an address is in: its first segment is `zh` for Chinese, English otherwise. */
export const localeOfPath = (pathname: string): Locale =>
  pathname === "/zh" || pathname.startsWith("/zh/") ? "zh-CN" : "en";

/** The language a route's `locale` parameter names; `undefined` for a segment no language has. */
export const localeOfSegment = (segment: string | undefined): Locale | undefined =>
  segment === undefined ? "en" : segment === "zh" ? "zh-CN" : undefined;

/** An address without its language segment: `/zh/docs` is `/docs`, and `/zh` is `/`. */
export const withoutLocale = (pathname: string): string => {
  if (localeOfPath(pathname) === "en") return pathname;
  return pathname.slice(3) || "/";
};

/** The address of a path, in a language: `/docs` for English, `/zh/docs` for Chinese. */
export const withLocale = (path: string, locale: Locale): string => {
  const segment = SEGMENTS[locale];
  if (segment === "") return path;
  return path === "/" ? `/${segment}` : `/${segment}${path}`;
};

/** Any Chinese the browser prefers, in any script or region, reads as Simplified Chinese. */
export const localeFromLanguages = (languages: readonly string[]): Locale =>
  languages.some((tag) => /^zh(?:-|$)/i.test(tag)) ? "zh-CN" : "en";

/**
 * Runs in <head> before <body> is parsed and takes a reader to the language they chose: the stored
 * choice first, and with none, Chinese when the browser prefers Chinese. A reader who chose nothing
 * and whose browser prefers anything else stays on the page they opened, in whatever language it
 * is, so a link to a Chinese page is never turned away. The browser runs this function's source on
 * its own, so it refers to nothing outside its body but the browser's globals.
 */
export function applyLanguage(key: string): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(key);
  } catch {
    // Without storage, only the browser's own languages decide.
  }
  const path = location.pathname;
  const onChinese = path === "/zh" || path.indexOf("/zh/") === 0;
  const languages =
    navigator.languages && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language || ""];
  const browserWantsChinese = languages.some((tag) => /^zh(?:-|$)/i.test(tag));
  let target: string | null = null;
  if (stored === "zh-CN" || (stored !== "en" && browserWantsChinese)) {
    if (!onChinese) target = path === "/" ? "/zh" : "/zh" + path;
  } else if (stored === "en" && onChinese) {
    target = path.slice(3) || "/";
  }
  if (target !== null) location.replace(target + location.search + location.hash);
}

/** The inline script of every page. */
export const LANGUAGE_SCRIPT = `try{(${applyLanguage.toString()})(${JSON.stringify(LANGUAGE_STORAGE_KEY)})}catch(e){}`;
