import { createSeo } from "@davloom/docs-engine/seo";
import { operationMarkdown } from "../api/markdown";
import { OPERATIONS, referencePath } from "../api/spec";
import { DEFAULT_LOCALE } from "../i18n/locale";
import { operationText } from "../i18n/messages/content";
import { GRAPH_PATH, nav } from "./nav";

const SUMMARY =
  "Davloom is an open-source WebDAV storage server with a web Dashboard. It runs free on Cloudflare Workers or self-hosted with Docker, and Finder, Windows Explorer and rclone mount it.";

// What a search engine and a model read beside the pages. The engine writes the documentation's
// part from the navigation; the API reference is this site's own, so it is added here.
export const seo = createSeo(nav, {
  summary: SUMMARY,
  full: {
    title: "The whole documentation as one text",
    note: "every page above in full, and every operation of the API, in English.",
  },
  fullExtras: OPERATIONS.map((operation) => ({
    path: referencePath(operation, DEFAULT_LOCALE),
    markdown: () => operationMarkdown(operation),
  })),
  extraPages: [
    GRAPH_PATH,
    "/reference",
    ...OPERATIONS.map((operation) => referencePath(operation, DEFAULT_LOCALE)),
  ],
  extraSections: [
    {
      title: "API reference",
      entries: [
        {
          title: "API reference",
          path: "/reference",
          note: "How to call the management API, and every operation of it.",
        },
        ...OPERATIONS.map((operation) => ({
          title: operationText(operation, DEFAULT_LOCALE).title,
          path: referencePath(operation, DEFAULT_LOCALE),
          note: `${operation.method} ${operation.path}`,
        })),
      ],
    },
  ],
});

/** Every page of the site once, as an address without a language segment. */
export const SITE_PAGES = seo.pages;

/**
 * sitemap.xml: a `url` for each page in each language, each naming every language's address of the
 * page and the English one for a reader of no language the site has, as Google's guide for sites in
 * several languages asks.
 */
export const sitemapXml = seo.sitemapXml;

/**
 * llms.txt, as llmstxt.org describes it: the site's name, a summary and the pages of its
 * documentation, each linked to its Markdown file (`/docs/quickstart.md`), and of its API reference,
 * each with a line on what it says, for a model that reads the site.
 */
export const llmsTxt = seo.llmsTxt;

/**
 * llms-full.txt: the English pages of the documentation, in the order of the sidebar, in full, then
 * every operation of the API as Markdown.
 */
export const llmsFullTxt = seo.llmsFullTxt;

/** robots.txt: every crawler may read every page, and the sitemap is where it is. */
export const robotsTxt = seo.robotsTxt;
