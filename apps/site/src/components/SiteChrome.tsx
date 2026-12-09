import {
  DocsChromeProvider,
  type DocsChromeHost,
  type DocsSearchHost,
} from "@davloom/docs-engine/chrome";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useMemo, type ReactNode } from "react";
import { languageChoices, settleFragment } from "../content/docs";
import { rememberLanguage } from "../i18n/locale";
import { appearance } from "./appearance";

// The search's index holds the text of every page, so it is a chunk of its own that loads when a
// reader first reaches for the search (the engine calls `load` then), not with the first page.
const search: DocsSearchHost = { load: () => import("../content/searchFind").then((m) => m.find) };

/**
 * What the engine's page chrome asks of this site: the router for navigation and the address, the
 * languages with this page's address in each, where a heading's anchor goes in the other language,
 * the search and the color mode. `SiteShell` puts it around the frame of each page. It must stay
 * out of the root route, whose code loads before any page: it holds the text of the documentation.
 */
export const SiteChrome = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const fragment = useRouterState({ select: (state) => state.location.hash }).replace(/^#/, "");
  const languages = useMemo(() => languageChoices(pathname, fragment), [pathname, fragment]);
  const host = useMemo<DocsChromeHost>(
    () => ({
      pathname,
      navigate: (href) => router.navigate({ href }),
      replaceUrl: (href) => router.history.replace(href),
      languages,
      rememberLanguage,
      settleFragment,
      search,
      appearance,
    }),
    [router, pathname, languages],
  );
  return <DocsChromeProvider host={host}>{children}</DocsChromeProvider>;
};
