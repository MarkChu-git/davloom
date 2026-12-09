import type { DocsLanguages } from "./locales";

// What a host describes its site with, once, as plain data: its name and address, its languages,
// its pages in the order of the sidebar, and what a translation says of each. Everything else in
// this package (the navigation, the search, the sitemap) is computed from it and the Markdown.

/** A page of the documentation. */
export interface SitePage {
  /** The page's path below the documentation's address; "" is the first page, at that address itself. */
  readonly slug: string;
  /** The Markdown file, by the path the host's sources have for it. */
  readonly file: string;
  /** The label in the sidebar and in search, shorter than the page's own title. */
  readonly label: string;
  /** What the page says in a sentence, for search engines and the search dialog. */
  readonly description: string;
}

/** A titled group of pages in the sidebar. */
export interface SiteGroup {
  readonly title: string;
  readonly pages: readonly SitePage[];
}

/** What a translation says of a page. */
export interface PageTranslation {
  readonly label: string;
  readonly description: string;
}

/** What a language says of the navigation, where the default language's own words are the data. */
export interface DocsTranslations {
  /** A group's title in the language, by the title the group has in the default language. */
  readonly groups?: Readonly<Record<string, string>>;
  /** A page's label and description in the language, by the page's file. */
  readonly pages?: Readonly<Record<string, PageTranslation>>;
}

/** The text of the links to a page's source, to a report of a problem and to an assistant. */
export interface DocsRepository {
  /** The address of the repository, without a trailing slash: `https://github.com/owner/name`. */
  readonly url: string;
  /** The branch the files are edited on. Default `main`. */
  readonly branch?: string;
  /** The label a new issue carries. Default `documentation`. */
  readonly feedbackLabel?: string;
  /** The title of the issue a reader opens about a page, from the page's title. Default `Docs: {title}`. */
  readonly feedbackTitle?: (pageTitle: string) => string;
  /** The body of that issue, from the page's address. Default names the page and asks what is wrong. */
  readonly feedbackBody?: (pageUrl: string) => string;
}

/** The picture a link to the site shows in a chat or a feed. */
export interface DocsShareImage {
  /** Where the picture is served: `/og.png`. */
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

/** What `defineDocsSite` takes. */
export interface DocsSiteConfig<L extends string = string> {
  /** The site's name: `og:site_name` and the first line of `llms.txt`. */
  readonly name: string;
  /** Where the site is served, with no trailing slash: for absolute canonical and alternate links. */
  readonly origin: string;
  readonly languages: DocsLanguages<L>;
  /** The pages, in groups, in the order of the sidebar, in the default language. */
  readonly groups: readonly SiteGroup[];
  /** Where the documentation is served: `/docs` (the default) puts the first page at `/docs`. */
  readonly docsBase?: string;
  /**
   * Where the other languages' files are: `content` reads the file of a page `docs/a.md` in `de` as
   * `content/de/docs/a.md`, and a file that is under `content` already, `content/b.md`, as
   * `content/de/b.md`. The default language reads each page's own file.
   */
  readonly translationsRoot: string;
  readonly translations?: Readonly<Partial<Record<L, DocsTranslations>>>;
  readonly repository: DocsRepository;
  /** The prompt a reader's assistant opens with, from the address of the page's Markdown. */
  readonly assistantPrompt?: (markdownUrl: string) => string;
  /** The card of a shared link. Without one, a page's head has no image tags. */
  readonly shareImage?: DocsShareImage;
}

/** A site, as `defineDocsSite` checked it, with each default filled in. */
export interface DocsSite<L extends string = string> extends DocsSiteConfig<L> {
  readonly docsBase: string;
}

const fail = (message: string): never => {
  throw new Error(`defineDocsSite: ${message}`);
};

/**
 * Checks a site's description and answers it with the defaults filled in. It throws for what would
 * make two pages share an address or a file, or an address that is not one.
 */
export const defineDocsSite = <const L extends string>(config: DocsSiteConfig<L>): DocsSite<L> => {
  const docsBase = config.docsBase ?? "/docs";
  if (!/^\/[^/]+(?:\/[^/]+)*$/.test(docsBase)) fail(`docsBase ${docsBase} is not a path`);
  if (!/^https?:\/\/[^/]+$/.test(config.origin)) {
    fail(`origin ${config.origin} must be an address with no path or trailing slash`);
  }
  if (config.translationsRoot.endsWith("/")) fail("translationsRoot must have no trailing slash");
  const slugs = new Set<string>();
  const files = new Set<string>();
  for (const group of config.groups) {
    for (const page of group.pages) {
      if (slugs.has(page.slug)) fail(`two pages have the slug "${page.slug}"`);
      if (files.has(page.file)) fail(`two pages have the file ${page.file}`);
      slugs.add(page.slug);
      files.add(page.file);
    }
  }
  return { ...config, docsBase };
};
