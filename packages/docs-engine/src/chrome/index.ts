// The page chrome alone: the top bar, its menu, the search, the language and color mode controls, and
// what the host provides them (`DocsChromeProvider`). It leaves out the Markdown renderer and the
// search palette, which load when they are wanted, so every page of a site can import it.
export { createAppearance } from "./appearance";
export type { Appearance } from "./appearance";
export { DocsLink } from "./DocsLink";
export { DocsShell, matchesCombination } from "./DocsShell";
export type {
  DocsBrand,
  DocsSearchHotKey,
  DocsSearchOptions,
  DocsShellThemeSwitch,
} from "./DocsShell";
export { changeMode } from "./changeMode";
export { isField, isTypingTarget, matchesHotKey, useHotKey } from "./hotkey";
export type { DocsHotKey } from "./hotkey";
export { isActivePath, normalizePath, placeLinks } from "./links";
export type { ResolvedTopLink } from "./links";
export { docsSidebarEntries } from "./sidebar";
export type { DocsSidebarInput } from "./sidebar";
export { ThemeHotKey } from "./ThemeHotKey";
export { ThemeSwitch } from "./ThemeSwitch";
export type { DocsThemeSwitchOptions, ThemeSwitchMode } from "./ThemeSwitch";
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
export type {
  DocsNavEntry,
  DocsNavFolder,
  DocsNavItem,
  DocsNavSection,
  DocsNavSeparator,
  DocsNavigation,
  DocsTopLink,
  DocsTopLinkActive,
  DocsTopLinkPlacement,
} from "./nav";
