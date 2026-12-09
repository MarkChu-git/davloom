// The public API of the engine: what a host (the site today) imports. Everything else in `src` is
// the engine's own and may change; README.md says what the host provides. The other entries in
// package.json (`./chrome`, `./page`, `./i18n`, `./messages`, `./headings`, `./code`, `./math`) are
// parts of this API that do not pull in the renderer, for a host's modules that load before the
// first page of documentation does.

export * from "./chrome";
export * from "./code";
export * from "./i18n";
export * from "./math";
export * from "./page";
export { DocPage } from "./page/DocPage";
export type { DocPageCrumb, DocPageLink, DocPageRail } from "./page/DocPage";
export { DocMarkdown } from "./markdown/DocMarkdown";
export { headingSlug, headingsOf } from "./markdown/headings";
export type { DocHeading } from "./markdown/headings";
export { PageHeadings, PageLinks } from "./markdown/pageContext";
export type { PageHeading } from "./markdown/pageContext";
