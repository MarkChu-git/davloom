import { isExternalHref } from "../site/href";
import type { DocsTopLink } from "./nav";

// Which links of the top bar a page shows where, and which one is marked as the section the page
// is in, as Fumadocs' `useLinkItems` and `isActive` (`fumadocs-ui/utils/urls`, MIT) decide.

/** An address without the one trailing slash a path may have: `/docs/` is `/docs`. */
export const normalizePath = (path: string): string =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

/** Whether `href` is the address `pathname` names, or, with `nested`, one above it. */
export const isActivePath = (href: string, pathname: string, nested = false): boolean => {
  const target = normalizePath(href);
  const path = normalizePath(pathname);
  return target === path || (nested && path.startsWith(`${target}/`));
};

/** A link of the top bar with what the shell decided for it. */
export interface ResolvedTopLink extends DocsTopLink {
  readonly isSelected: boolean;
  readonly external: boolean;
}

/** Whether a link is marked on the page at `pathname`: as it says, or as its `active` mode decides. */
const selected = (link: DocsTopLink, pathname: string): boolean => {
  if (link.isSelected !== undefined) return link.isSelected;
  const mode = link.active ?? "url";
  return mode !== "none" && isActivePath(link.href, pathname, mode === "nested-url");
};

/** The links of the top bar (`nav`) and of a phone's menu (`menu`) for a page at `pathname`. */
export const placeLinks = (
  links: readonly DocsTopLink[],
  pathname: string,
): { readonly nav: ResolvedTopLink[]; readonly menu: ResolvedTopLink[] } => {
  const nav: ResolvedTopLink[] = [];
  const menu: ResolvedTopLink[] = [];
  for (const link of links) {
    const resolved: ResolvedTopLink = {
      ...link,
      isSelected: selected(link, pathname),
      external: link.external ?? isExternalHref(link.href),
    };
    if (link.on !== "menu") nav.push(resolved);
    if (link.on !== "nav") menu.push(resolved);
  }
  return { nav, menu };
};
