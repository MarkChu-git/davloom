import { createRequests, readOpenApi, type ReferenceHost } from "@davloom/docs-engine/openapi";
import { createSeo } from "@davloom/docs-engine/seo";
import { createHead, createSiteNav, defineDocsSite } from "@davloom/docs-engine/site";
import document from "./openapi.json" with { type: "json" };

// What the site is. Plain data, so vite.config.ts and the build script read it too.

export const site = defineDocsSite<"en">({
  name: "Example docs",
  origin: "https://docs.example",
  languages: {
    default: "en",
    list: [{ tag: "en", segment: "", name: "English", ogLocale: "en_US" }],
    storageKey: "example-language",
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
          description: "What this site is.",
        },
        {
          slug: "writing",
          file: "content/writing.md",
          label: "Writing a page",
          description: "What a page can hold.",
        },
      ],
    },
  ],
});

export const nav = createSiteNav(site);
export const head = createHead(site);
export const reference = readOpenApi(document);
export const referenceHost: ReferenceHost = {
  reference,
  requests: createRequests(reference),
  hrefOf: ({ slug }) => `/api/${slug}`,
};

/** Every address to write a page for. */
export const PATHS = ["/docs", "/docs/writing", ...reference.operations.map(referenceHost.hrefOf)];

export const seo = createSeo(nav, {
  summary: "An example of a documentation site.",
  full: { title: "The whole documentation as one text", note: "every page in full." },
  extraPages: reference.operations.map(referenceHost.hrefOf),
});
