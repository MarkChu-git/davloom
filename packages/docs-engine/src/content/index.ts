// The Markdown of a site's pages and what is derived from it. It holds the text of every page, so
// only the modules that render a page import it.

export { createDocsContent, firstHeading } from "./content";
export type { DocsContent, DocsContentConfig } from "./content";
