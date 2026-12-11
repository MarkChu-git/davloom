// The Markdown of a site's pages and what is derived from it. It holds the text of every page, so
// only the modules that render a page import it.

export { createDocsContent, docsPageMeta, firstHeading } from "./content";
export type { DocsContent, DocsContentConfig, DocsPageMeta } from "./content";
export { splitFrontmatter, withFrontmatter } from "../markdown/frontmatter";
export type { Frontmatter, SplitFrontmatter } from "../markdown/frontmatter";
export { codeRegion, expandIncludes, markdownSection } from "../markdown/include";
export type { IncludeOptions, ReadFile } from "../markdown/include";
