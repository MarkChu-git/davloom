import { useEffect, useEffectEvent } from "react";
import { useEngineT } from "../i18n/context";
import { useDocsChrome } from "./host";

/** A fragment as its element's id has it; one that is not well encoded stays as it is. */
export const decoded = (fragment: string): string => {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
};

/**
 * Once a page is shown, makes its address name a part of it. The host's script in <head> moves a
 * reader to the page of their language and keeps the fragment as it was, which names a heading of
 * the other language's page, whose anchors differ: the host's `settleFragment` then gives the
 * anchor of the heading at the same place, and a fragment that names nothing leaves the address
 * (formal/site Language). It runs when the page's language is set, and does nothing for a host with
 * no `settleFragment`.
 */
export const useSettledFragment = (): void => {
  const host = useDocsChrome();
  const { locale } = useEngineT();
  // The effect runs again for a new language only, but it asks the host as it is by then.
  const settle = useEffectEvent((language: string) => {
    const { pathname, search, hash } = window.location;
    const fragment = decoded(hash.replace(/^#/, ""));
    const settled =
      host.settleFragment?.({
        locale: language,
        pathname,
        fragment,
        exists: (id) => document.getElementById(id) !== null,
      }) ?? fragment;
    if (settled === fragment) return;
    host.replaceUrl(`${pathname}${search}${settled === "" ? "" : `#${settled}`}`);
    if (settled !== "") document.getElementById(settled)?.scrollIntoView();
  });
  useEffect(() => {
    settle(locale);
  }, [locale]);
};
