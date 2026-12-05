import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { settledFragment } from "../content/docs";
import { basePath, DOC_PAGES } from "../content/nav";
import { useT } from "../i18n/context";
import { withoutLocale } from "../i18n/locale";

const decoded = (fragment: string): string => {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
};

/**
 * Once a page is shown, makes its address name a part of it. The script in <head> moves a reader to
 * the page of their language and keeps the fragment as it was, which names a heading of the other
 * language's page, whose anchors differ: the address then holds the anchor of the heading at the
 * same place, and a fragment that names nothing leaves the address (formal/site Language).
 */
export const useSettledFragment = (): void => {
  const router = useRouter();
  const { locale } = useT();
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const fragment = decoded(hash.replace(/^#/, ""));
    const base = withoutLocale(pathname);
    const page = DOC_PAGES.find((candidate) => basePath(candidate) === base);
    const settled = settledFragment(
      page,
      locale,
      fragment,
      (id) => document.getElementById(id) !== null,
    );
    if (settled === fragment) return;
    router.history.replace(`${pathname}${search}${settled === "" ? "" : `#${settled}`}`);
    if (settled !== "") document.getElementById(settled)?.scrollIntoView();
  }, [router, locale]);
};
