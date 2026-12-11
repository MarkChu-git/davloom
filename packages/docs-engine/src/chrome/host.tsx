import { createContext, use, type ReactNode } from "react";

/** The color mode a page can be in: one of the two, or whichever the browser prefers. */
export type AppearanceMode = "light" | "dark" | "system";

/**
 * The color mode of the page, which the host keeps (`createAppearance`) and the toggle reads. It is
 * an external store, as React's `useSyncExternalStore` takes one.
 */
export interface DocsAppearance {
  /** Calls `onChange` whenever the mode changes; answers the function that stops it. */
  subscribe: (onChange: () => void) => () => void;
  /** The mode in use. */
  getMode: () => AppearanceMode;
  /** Shows and stores a mode. */
  setMode: (mode: AppearanceMode) => void;
}

/** One result of the search: where it goes and what the reader sees of it. */
export interface DocsSearchResult {
  /** The address the result goes to, with its fragment for a heading. */
  readonly href: string;
  readonly label: string;
  /** What the result is in a few words, shown after its label: a page's description, a snippet. */
  readonly detail: string;
  /** What kind of thing the result is, such as the section of the site it is in. */
  readonly group: string;
  /**
   * The name of the page the result is on, for a result of a query: the palette lists the results
   * of one page together under its name. Without it, a result is listed under its `group`.
   */
  readonly page?: string;
  /** The words of the label and detail that the query met, to mark; none marks nothing. */
  readonly marks?: readonly string[];
}

/** Answers a query in a language; an empty query lists what the search shows first. */
export type DocsFind = (
  query: string,
  locale: string,
) => readonly DocsSearchResult[] | Promise<readonly DocsSearchResult[]>;

/** What the host gives the search. The index it searches is the host's. */
export interface DocsSearchHost {
  /**
   * Loads the index and answers with the function that searches it. The engine calls it when a
   * reader reaches for the search (the pointer over its button, the keyboard on it, a shortcut),
   * so a host reads its index with a dynamic `import()` here and a visitor who never searches does
   * not download it. A host may call it more than once and gets the same answer each time.
   */
  load: () => Promise<DocsFind>;
}

/** One language a page can be read in, and where the page is in it. */
export interface DocsLanguageChoice {
  /** A BCP 47 tag, such as `zh-CN`. */
  readonly locale: string;
  /** What the language calls itself, so a reader finds theirs whichever language the page is in. */
  readonly name: string;
  /** The address of this page, with its fragment, in that language. */
  readonly href: string;
}

/** What the page's address asks `settleFragment`. */
export interface FragmentRequest {
  /** The language the page is shown in. */
  readonly locale: string;
  /** The address the browser is at, with no language mapping done. */
  readonly pathname: string;
  /** The fragment of the address, decoded, without its `#`. Never empty. */
  readonly fragment: string;
  /** Tells whether the page has an element with this id. */
  readonly exists: (id: string) => boolean;
}

/**
 * What the engine's page chrome asks of the site that hosts it. The chrome (the top bar, its menu,
 * the search, the language and color mode controls) imports no router and no content, so each
 * thing that depends on either is here. `apps/site` builds this from TanStack Router and its own
 * content; a test builds it from plain values.
 */
export interface DocsChromeHost {
  /** The path the browser is at, with the language segment: a menu opened on it closes when it changes. */
  readonly pathname: string;
  /**
   * Goes to an address of this site without reloading the page. The link of Astryx's components
   * (`DocsLink`) and the search call it for a click on a path of the site.
   */
  navigate: (href: string) => void | Promise<void>;
  /** Changes the address in place, without a new entry in the history. */
  replaceUrl: (href: string) => void;
  /** Every language the site has, in the order to list them, with this page's address in each. */
  readonly languages: readonly DocsLanguageChoice[];
  /** Keeps the language a reader chose, where the host's first-paint script reads it. */
  rememberLanguage: (locale: string) => void;
  /**
   * The fragment an address should keep once the page is shown, `""` for none. Optional: without
   * it the address is left as it came. The host's script that moves a reader to the page of their
   * language leaves the fragment as it was, which may name a heading of the other language's page.
   */
  settleFragment?: (request: FragmentRequest) => string;
  readonly search: DocsSearchHost;
  readonly appearance: DocsAppearance;
}

const HostContext = createContext<DocsChromeHost | undefined>(undefined);
const NavigateContext = createContext<DocsChromeHost["navigate"] | undefined>(undefined);

/**
 * Gives `DocsLink` the host's `navigate` and nothing else. A host puts it above its Astryx
 * `LinkProvider`, where the rest of the host (its languages and its content) is not at hand or
 * would load too early; `DocsChromeProvider` below it gives the chrome all of it.
 */
export const DocsNavigationProvider = ({
  navigate,
  children,
}: {
  navigate: DocsChromeHost["navigate"];
  children: ReactNode;
}) => <NavigateContext value={navigate}>{children}</NavigateContext>;

/** Gives the page chrome below it the host's router, search, languages and color mode. */
export const DocsChromeProvider = ({
  host,
  children,
}: {
  host: DocsChromeHost;
  children: ReactNode;
}) => (
  <HostContext value={host}>
    <DocsNavigationProvider navigate={host.navigate}>{children}</DocsNavigationProvider>
  </HostContext>
);

/** The host's `navigate`. It fails without `DocsNavigationProvider` or `DocsChromeProvider` above. */
export const useDocsNavigate = (): DocsChromeHost["navigate"] => {
  const navigate = use(NavigateContext);
  if (navigate === undefined) {
    throw new Error(
      "DocsLink of @davloom/docs-engine needs a DocsNavigationProvider or DocsChromeProvider above it.",
    );
  }
  return navigate;
};

/** The host of the page chrome. It fails outside `DocsChromeProvider`, which is a host's mistake. */
export const useDocsChrome = (): DocsChromeHost => {
  const host = use(HostContext);
  if (host === undefined) {
    throw new Error("The page chrome of @davloom/docs-engine needs a DocsChromeProvider above it.");
  }
  return host;
};
