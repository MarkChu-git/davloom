import { SITE_URL } from "../content/nav";
import { DEFAULT_LOCALE, LOCALES, withLocale, type Locale } from "./locale";

/**
 * The links in a page's head that tell a search engine where the page lives and where its
 * translations are: its own address, an address for each language, and the English one for a reader
 * of no language the site has. `path` is the page without a language segment, such as `/docs`.
 */
export const languageLinks = (path: string, locale: Locale) => [
  { rel: "canonical", href: `${SITE_URL}${withLocale(path, locale)}` },
  ...LOCALES.map((alternate) => ({
    rel: "alternate",
    hrefLang: alternate,
    href: `${SITE_URL}${withLocale(path, alternate)}`,
  })),
  {
    rel: "alternate",
    hrefLang: "x-default",
    href: `${SITE_URL}${withLocale(path, DEFAULT_LOCALE)}`,
  },
];
