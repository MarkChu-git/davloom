import type { DocsSite } from "./config";
import { createLocales, type DocsLocales } from "./locales";

/** One `<link>` of a page's head. */
export interface HeadLink {
  readonly rel: string;
  readonly href: string;
  readonly hrefLang?: string;
}

/** One `<meta>` of a page's head, or its `<title>`. */
export type HeadMeta = Readonly<Record<string, string>>;

/** What a page's head says about it: the page without a language segment, and what it is. */
export interface PageMetaInput {
  readonly title: string;
  readonly description: string;
  /** The page without a language segment, such as `/docs`. */
  readonly path: string;
}

/** The tags of a page's head that tell a search engine and a chat about it. */
export interface DocsHead<L extends string = string> {
  /**
   * The links in a page's head that tell a search engine where the page lives and where its
   * translations are: its own address, an address for each language, and the default one for a
   * reader of no language the site has. `path` is the page without a language segment.
   */
  readonly languageLinks: (path: string, locale: L) => HeadLink[];
  /**
   * The tags of a page's head: its title and description for a search engine, and the same for a
   * link shared in a chat or a feed (Open Graph and Twitter), in the language the page is in.
   */
  readonly pageMeta: (input: PageMetaInput, locale: L) => HeadMeta[];
  /** The address of the picture a shared link shows, or `undefined` when the site has none. */
  readonly shareImage: string | undefined;
}

/**
 * What a head needs of a site: its name and address, its languages and its card. A host whose
 * first scripts make heads can give these alone, so they do not carry the list of pages.
 */
export type DocsHeadSite<L extends string = string> = Pick<
  DocsSite<L>,
  "name" | "origin" | "languages" | "shareImage"
>;

export const createHead = <L extends string>(
  site: DocsHeadSite<L>,
  locales: DocsLocales<L> = createLocales(site.languages),
): DocsHead<L> => {
  const { origin } = site;
  const { LOCALES, DEFAULT_LOCALE, withLocale, ogLocaleOf } = locales;
  const image = site.shareImage;
  const shareImage = image === undefined ? undefined : `${origin}${image.path}`;

  const languageLinks = (path: string, locale: L): HeadLink[] => [
    { rel: "canonical", href: `${origin}${withLocale(path, locale)}` },
    ...LOCALES.map((alternate) => ({
      rel: "alternate",
      hrefLang: alternate as string,
      href: `${origin}${withLocale(path, alternate)}`,
    })),
    {
      rel: "alternate",
      hrefLang: "x-default",
      href: `${origin}${withLocale(path, DEFAULT_LOCALE)}`,
    },
  ];

  const pageMeta = ({ title, description, path }: PageMetaInput, locale: L): HeadMeta[] => [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: site.name },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: `${origin}${withLocale(path, locale)}` },
    { property: "og:locale", content: ogLocaleOf(locale) },
    ...LOCALES.filter((other) => other !== locale).map((other) => ({
      property: "og:locale:alternate",
      content: ogLocaleOf(other),
    })),
    ...(image === undefined || shareImage === undefined
      ? []
      : [
          { property: "og:image", content: shareImage },
          { property: "og:image:width", content: String(image.width) },
          { property: "og:image:height", content: String(image.height) },
        ]),
    { name: "twitter:card", content: shareImage === undefined ? "summary" : "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    ...(shareImage === undefined ? [] : [{ name: "twitter:image", content: shareImage }]),
  ];

  return { languageLinks, pageMeta, shareImage };
};
