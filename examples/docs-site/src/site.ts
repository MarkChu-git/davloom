import { createRequests, readOpenApi, type ReferenceHost } from "@davloom/docs-engine/openapi";
import { createSeo } from "@davloom/docs-engine/seo";
import { createHead, createSiteNav, defineDocsSite } from "@davloom/docs-engine/site";
import document from "./openapi.json" with { type: "json" };

// What the site is. Plain data, so vite.config.ts and the build script read it too.

/** The languages of the site, by their tags. */
export type Locale = "en";

export const site = defineDocsSite<Locale>({
  name: "Docs engine",
  origin: "https://docs.example",
  languages: {
    default: "en",
    list: [{ tag: "en", segment: "", name: "English", ogLocale: "en_US" }],
    storageKey: "docs-language",
  },
  translationsRoot: "content",
  repository: { url: "https://git.example/docs" },
  groups: [
    {
      title: "Start",
      pages: [
        {
          slug: "",
          file: "content/index.md",
          label: "Introduction",
          description: "What the engine makes, and what stays yours.",
        },
        {
          slug: "start",
          file: "content/start.md",
          label: "Start a site",
          description: "Copy this site, make it yours and run it.",
        },
      ],
    },
    {
      title: "Write",
      pages: [
        {
          slug: "pages",
          file: "content/pages.md",
          label: "Pages and the sidebar",
          description: "Add a page, order the sidebar and link between pages.",
        },
        {
          slug: "writing",
          file: "content/writing.md",
          label: "Blocks of a page",
          description: "Callouts, cards, tabs, steps and accordions in Markdown.",
        },
        {
          slug: "code",
          file: "content/code.md",
          label: "Code, diagrams and formulas",
          description: "Code blocks with titles and marks, diagrams and formulas.",
        },
        {
          slug: "api-reference",
          file: "content/api-reference.md",
          label: "An API reference",
          description: "Make a page for each operation of an OpenAPI document.",
        },
      ],
    },
    {
      title: "Set up",
      pages: [
        {
          slug: "languages",
          file: "content/languages.md",
          label: "More languages",
          description: "Add a language and translate the pages one at a time.",
        },
        {
          slug: "look",
          file: "content/look.md",
          label: "Colors, logo and layout",
          description: "Change the theme, the top bar and the parts of a page.",
        },
        {
          slug: "publish",
          file: "content/publish.md",
          label: "Publish the site",
          description: "Build the site and serve its files from any host.",
        },
      ],
    },
  ],
});

export const nav = createSiteNav(site);
export const { localeOfPath, localeOfSegment, withLocale, dirOf, LOCALES, LANGUAGE_SCRIPT } =
  nav.locales;
export const head = createHead(site, nav.locales);

export const reference = readOpenApi(document);
const requests = createRequests(reference);
/** The API reference in a language. */
export const referenceHost = (locale: Locale): ReferenceHost => ({
  reference,
  requests,
  hrefOf: ({ slug }) => withLocale(`/api/${slug}`, locale),
});

const operationPaths = reference.operations.map(({ slug }) => `/api/${slug}`);

/** Every address to write a page for, in each language. */
export const PATHS = [
  ...nav.prerenderedPaths,
  ...LOCALES.flatMap((locale) => operationPaths.map((path) => withLocale(path, locale))),
];

export const seo = createSeo(nav, {
  summary: "How to make a documentation site with the engine.",
  full: { title: "The whole documentation as one text", note: "every page in full." },
  extraPages: operationPaths,
});
