import type { SitePage } from "../site/config";
import type { SiteNav } from "../site/nav";
import { flattenPages } from "../site/tree";

/** One link of `llms.txt`: a title, an address on the site and a line on what it says. */
export interface LlmsEntry {
  readonly title: string;
  /** The address below the site's origin, with a language segment if the page is in another language. */
  readonly path: string;
  readonly note: string;
}

/** What a host adds to the sitemap and to `llms.txt`. */
export interface DocsSeoConfig {
  /** What the site is, in a sentence or two: the quote under the title of `llms.txt`. */
  readonly summary: string;
  /** The link of `llms.txt`'s optional section to `llms-full.txt`: its title and a line on what it holds. */
  readonly full: { readonly title: string; readonly note: string };
  /** The pages of the site that are not documentation, as addresses with no language segment. */
  readonly extraPages?: readonly string[];
  /**
   * Parts of `llms-full.txt` after the documentation's pages, such as the operations of an API
   * reference: the address each is read at, and its text as Markdown. Without it the file holds
   * the pages alone.
   */
  readonly fullExtras?: readonly { readonly path: string; readonly markdown: () => string }[];
  /** Sections of `llms.txt` after the documentation's, such as an API reference. */
  readonly extraSections?: readonly {
    readonly title: string;
    readonly entries: readonly LlmsEntry[];
  }[];
}

/** What a search engine and a model read beside the pages; `createSeo` makes it. */
export interface DocsSeo {
  /** Every page of the site once, as an address without a language segment. */
  readonly pages: readonly string[];
  /**
   * sitemap.xml: a `url` for each page in each language, each naming every language's address of
   * the page and the default one for a reader of no language the site has, as Google's guide for
   * sites in several languages asks.
   */
  readonly sitemapXml: () => string;
  /**
   * llms.txt, as llmstxt.org describes it: the site's name, a summary and the pages of its
   * documentation, each linked to its Markdown file (`/docs/quickstart.md`) with a line on what it
   * says, for a model that reads the site.
   */
  readonly llmsTxt: () => string;
  /**
   * llms-full.txt: the pages of the documentation in the default language, in the order of the
   * sidebar, in full, then the host's `fullExtras`. `sourceOf` gives a page's Markdown: the build reads the files.
   */
  readonly llmsFullTxt: (sourceOf: (page: SitePage) => string) => string;
  /** robots.txt: every crawler may read every page, and the sitemap is where it is. */
  readonly robotsTxt: () => string;
}

const escapeXml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export const createSeo = <L extends string>(nav: SiteNav<L>, config: DocsSeoConfig): DocsSeo => {
  const { origin, name } = nav.site;
  const { LOCALES, DEFAULT_LOCALE, withLocale } = nav.locales;

  const pages: readonly string[] = [
    "/",
    ...nav.pages.map((page) => nav.docPath(page, DEFAULT_LOCALE)),
    ...(config.extraPages ?? []),
  ];

  const sitemapXml = (): string => {
    const entries = pages.flatMap((path) =>
      LOCALES.map((locale) => {
        const alternates = [
          ...LOCALES.map(
            (alternate) =>
              `    <xhtml:link rel="alternate" hreflang="${alternate}" href="${origin}${withLocale(path, alternate)}"/>`,
          ),
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${origin}${withLocale(path, DEFAULT_LOCALE)}"/>`,
        ];
        return `  <url>\n    <loc>${escapeXml(`${origin}${withLocale(path, locale)}`)}</loc>\n${alternates.join("\n")}\n  </url>`;
      }),
    );
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join("\n")}\n</urlset>\n`;
  };

  const link = ({ title, path, note }: LlmsEntry) => `- [${title}](${origin}${path}): ${note}`;

  const llmsTxt = (): string => {
    const sections = [
      ...nav.groups.map(
        (group) =>
          `## ${group.title}\n\n${flattenPages([group])
            .map((page) =>
              link({
                title: page.label,
                path: nav.markdownPath(page, DEFAULT_LOCALE),
                note: nav.pageText(page, DEFAULT_LOCALE).description,
              }),
            )
            .join("\n")}`,
      ),
      ...(config.extraSections ?? []).map(
        (section) => `## ${section.title}\n\n${section.entries.map(link).join("\n")}`,
      ),
    ];
    return `# ${name}\n\n> ${config.summary}\n\n${sections.join("\n\n")}\n\n## Optional\n\n${link({
      title: config.full.title,
      path: "/llms-full.txt",
      note: config.full.note,
    })}\n`;
  };

  /** One part of llms-full.txt: the address it comes from, then its Markdown. */
  const part = (path: string, markdown: string) =>
    `<!-- ${origin}${path} -->\n\n${markdown.trim()}`;

  const llmsFullTxt = (sourceOf: (page: SitePage) => string): string => {
    const parts = [
      ...nav.pages.map((doc) => part(nav.docPath(doc, DEFAULT_LOCALE), sourceOf(doc))),
      ...(config.fullExtras ?? []).map((extra) => part(extra.path, extra.markdown())),
    ];
    return `# ${name}\n\n> ${config.summary}\n\n${parts.join("\n\n---\n\n")}\n`;
  };

  const robotsTxt = (): string => `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;

  return { pages, sitemapXml, llmsTxt, llmsFullTxt, robotsTxt };
};
