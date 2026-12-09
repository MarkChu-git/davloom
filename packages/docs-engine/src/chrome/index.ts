// The page chrome alone: the top bar, its menu, the search, the language and color mode controls, and
// what the host provides them (`DocsChromeProvider`). It leaves out the Markdown renderer and the
// search palette, which load when they are wanted, so every page of a site can import it.
export { createAppearance } from "./appearance";
export type { Appearance } from "./appearance";
export { DocsLink } from "./DocsLink";
export { DocsShell } from "./DocsShell";
export type { DocsBrand } from "./DocsShell";
export { DocsChromeProvider, DocsNavigationProvider, useDocsChrome, useDocsNavigate } from "./host";
export type {
  AppearanceMode,
  DocsAppearance,
  DocsChromeHost,
  DocsFind,
  DocsLanguageChoice,
  DocsSearchHost,
  DocsSearchResult,
  FragmentRequest,
} from "./host";
export { lazyOptional } from "./lazyOptional";
export type { DocsNavEntry, DocsNavItem, DocsNavSection, DocsNavigation, DocsTopLink } from "./nav";
