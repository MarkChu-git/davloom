import {
  DocsChromeProvider,
  type DocsChromeHost,
  type DocsSearchHost,
} from "@davloom/docs-engine/chrome";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useMemo, type ReactNode } from "react";
import { languageChoices, settleFragment } from "../content/docs";
import { preloadLink } from "../content/load";
import { rememberLanguage } from "../i18n/locale";
import { appearance } from "./appearance";

// The search's index holds the text of every page, so it is a chunk of its own that loads when a
// reader first reaches for the search (the engine calls `load` then), not with the first page.
const search: DocsSearchHost = {
  load: () => import("../content/searchFind").then((m) => m.loadFind()),
};

/**
 * What the engine's page chrome asks of this site: the router for navigation and the address, the
 * languages with this page's address in each, where a heading's anchor goes in the other language,
 * the search and the color mode. `SiteShell` puts it around the frame of each page. It must stay
 * out of the root route, whose code loads before any page: it holds what every page knows of the
 * documentation's files.
 */
export const SiteChrome = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  // A page of the documentation loads its own text; pointing at a link to another, or moving the
  // focus to it, starts loading that one's.
  useEffect(() => {
    const intent = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link instanceof HTMLAnchorElement) preloadLink(link);
    };
    document.addEventListener("pointerover", intent, { passive: true });
    document.addEventListener("focusin", intent);
    return () => {
      document.removeEventListener("pointerover", intent);
      document.removeEventListener("focusin", intent);
    };
  }, []);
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
