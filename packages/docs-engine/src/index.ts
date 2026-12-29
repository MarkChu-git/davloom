// The public API of the engine: what a host (the site today) imports. Everything else in `src` is
// the engine's own and may change; README.md says what the host provides. The other entries in
// package.json (`./chrome`, `./page`, `./i18n`, `./messages`, `./headings`, `./code`, `./math`,
// `./site`, `./content`, `./search`, `./seo`) are parts of this API that do not pull in the
// renderer, for a host's modules that load before the first page of documentation does.
// `./openapi`, the data of an API reference, is for a host that has one and is not in this entry.
// `./build` is for Node and Bun only (the files a build writes) and is not in this entry.

export * from "./chrome";
export * from "./code";
export * from "./content";
export * from "./i18n";
export * from "./math";
export * from "./page";
export * from "./search";
export * from "./seo";
export * from "./site";
export { DocPage } from "./page/DocPage";
export type {
  DocPageCrumb,
  DocPageLink,
  DocPageRail,
  DocPageToc,
  DocPageTocPopover,
} from "./page/DocPage";
export { DocMarkdown } from "./markdown/DocMarkdown";
export { headingSlug, headingsOf } from "./markdown/headings";
export type { DocHeading } from "./markdown/headings";
export { PageHeadings, PageLinks } from "./markdown/pageContext";
export type { PageHeading } from "./markdown/pageContext";
