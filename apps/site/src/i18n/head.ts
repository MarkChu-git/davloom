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

const OG_LOCALES: Readonly<Record<Locale, string>> = { en: "en_US", "zh-CN": "zh_CN" };

/** The picture a link to the site shows in a chat or a feed: the landing page, 1200 by 630. */
export const SHARE_IMAGE = `${SITE_URL}/og.png`;

/**
 * The tags of a page's head: its title and description for a search engine, and the same for a
 * link shared in a chat or a feed (Open Graph and Twitter), in the language the page is in.
 */
export const pageMeta = (
  { title, description, path }: { title: string; description: string; path: string },
  locale: Locale,
) => [
  { title },
  { name: "description", content: description },
  { property: "og:type", content: "website" },
  { property: "og:site_name", content: "Davloom" },
  { property: "og:title", content: title },
  { property: "og:description", content: description },
  { property: "og:url", content: `${SITE_URL}${withLocale(path, locale)}` },
  { property: "og:locale", content: OG_LOCALES[locale] },
  ...LOCALES.filter((other) => other !== locale).map((other) => ({
    property: "og:locale:alternate",
    content: OG_LOCALES[other],
  })),
  { property: "og:image", content: SHARE_IMAGE },
  { property: "og:image:width", content: "1200" },
  { property: "og:image:height", content: "630" },
  { name: "twitter:card", content: "summary_large_image" },
  { name: "twitter:title", content: title },
  { name: "twitter:description", content: description },
  { name: "twitter:image", content: SHARE_IMAGE },
];
