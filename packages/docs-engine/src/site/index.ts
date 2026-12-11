// A site's description and what is computed from it with no file and no bundler feature: the
// languages and their addresses, the navigation, the tags of a page's head. A host's modules that
// load before the first page of documentation do, and its build scripts, import this entry.

export { defineDocsSite, isSiteFolder, isSiteLink, isSitePage } from "./config";
export type {
  DocsSidebarOptions,
  SiteEntry,
  SiteFolder,
  SiteGroup,
  SiteLink,
  SitePage,
  SiteSeparator,
  DocsRepository,
  DocsShareImage,
  DocsSite,
  DocsSiteConfig,
  DocsTranslations,
  PageTranslation,
} from "./config";
export { createHead } from "./head";
export { isExternalHref, linkHrefProblem } from "./href";
export type { DocsHead, DocsHeadSite, HeadLink, HeadMeta, PageMetaInput } from "./head";
export { applyLanguage, createLocales } from "./locales";
export type { DocsLanguage, DocsLanguages, DocsLocales, ScriptLanguage } from "./locales";
export { askAbout, assistantHref } from "./assistant";
export { createSiteNav, mapLinkDestinations, trimSlashes } from "./nav";
export type { AnchorOf, SiteNav } from "./nav";
export {
  flattenPages,
  foldersTo,
  linkIsExternal,
  pathTo,
  siblingsOf,
  startsOpen,
  titlesOf,
  trailTo,
} from "./tree";
export type { TrailOptions, TrailStep, TreeStep } from "./tree";
export { decodePath, editDistance, suggestPages, wordsOf } from "./suggest";
export type { SuggestOptions } from "./suggest";
