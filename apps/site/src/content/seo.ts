import { OPERATIONS, referencePath } from "../api/spec";
import { DOC_GROUPS, DOC_PAGES, SITE_URL, docPath, markdownPath, type DocPage } from "./nav";
import { DEFAULT_LOCALE, LOCALES, withLocale } from "../i18n/locale";
import { operationText, pageText } from "../i18n/messages/content";

const escapeXml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Every page of the site once, as an address without a language segment. */
export const SITE_PAGES: readonly string[] = [
  "/",
  ...DOC_PAGES.map((page) => docPath(page, DEFAULT_LOCALE)),
  "/reference",
  ...OPERATIONS.map((operation) => referencePath(operation, DEFAULT_LOCALE)),
];

/**
 * sitemap.xml: a `url` for each page in each language, each naming every language's address of the
 * page and the English one for a reader of no language the site has, as Google's guide for sites in
 * several languages asks.
 */
export const sitemapXml = (): string => {
  const entries = SITE_PAGES.flatMap((path) =>
    LOCALES.map((locale) => {
      const alternates = [
        ...LOCALES.map(
          (alternate) =>
            `    <xhtml:link rel="alternate" hreflang="${alternate}" href="${SITE_URL}${withLocale(path, alternate)}"/>`,
        ),
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}${withLocale(path, DEFAULT_LOCALE)}"/>`,
      ];
      return `  <url>\n    <loc>${escapeXml(`${SITE_URL}${withLocale(path, locale)}`)}</loc>\n${alternates.join("\n")}\n  </url>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join("\n")}\n</urlset>\n`;
};

const link = (title: string, path: string, note: string) =>
  `- [${title}](${SITE_URL}${path}): ${note}`;

const SUMMARY =
  "Davloom is an open-source WebDAV storage server with a web Dashboard. It runs free on Cloudflare Workers or self-hosted with Docker, and Finder, Windows Explorer and rclone mount it.";

/**
 * llms.txt, as llmstxt.org describes it: the site's name, a summary and the pages of its
 * documentation, each linked to its Markdown file (`/docs/quickstart.md`), and of its API reference,
 * each with a line on what it says, for a model that reads the site.
 */
export const llmsTxt = (): string => {
  const sections = DOC_GROUPS.map(
    (group) =>
      `## ${group.title}\n\n${group.pages
        .map((page) =>
          link(
            page.label,
            markdownPath(page, DEFAULT_LOCALE),
            pageText(page, DEFAULT_LOCALE).description,
          ),
        )
        .join("\n")}`,
  );
  const reference = `## API reference\n\n${[
    link(
      "API reference",
      "/reference",
      "How to call the management API, and every operation of it.",
    ),
    ...OPERATIONS.map((operation) =>
      link(
        operationText(operation, DEFAULT_LOCALE).title,
        referencePath(operation, DEFAULT_LOCALE),
        `${operation.method} ${operation.path}`,
      ),
    ),
  ].join("\n")}`;
  return `# Davloom\n\n> ${SUMMARY}\n\n${sections.join("\n\n")}\n\n${reference}\n\n## Optional\n\n- [The whole documentation as one text](${SITE_URL}/llms-full.txt): every page above in full, in English.\n`;
};

/**
 * llms-full.txt: the English pages of the documentation, in the order of the sidebar, in full.
 * `sourceOf` gives a page's Markdown: the build reads the files, as the page's own code cannot.
 */
export const llmsFullTxt = (sourceOf: (page: DocPage) => string): string => {
  const page = (doc: DocPage) =>
    `<!-- ${SITE_URL}${docPath(doc, DEFAULT_LOCALE)} -->\n\n${sourceOf(doc).trim()}`;
  return `# Davloom\n\n> ${SUMMARY}\n\n${DOC_PAGES.map(page).join("\n\n---\n\n")}\n`;
};
