import {
  isSiteFolder,
  isSiteLink,
  isSitePage,
  type SiteEntry,
  type SiteFolder,
  type SiteLink,
  type SitePage,
  type SiteSeparator,
} from "./config";

// The sidebar's tree of a site's description: its groups, folders, pages, separators and links, and
// what is computed from it with no address and no language: the pages in order, the path from the
// top of the tree to a page, the trail above a page and whether a folder starts open. The walks are
// those of Fumadocs' page tree (`fumadocs-core/page-tree`: `flattenTree`, `findPath`,
// `findSiblings`; `fumadocs-core/breadcrumb`: `getBreadcrumbItemsFromPath`; and the `defaultOpen`
// rule of `fumadocs-ui`'s `SidebarFolder`), MIT, adapted to this description.

/** A node on the way from the top of the tree to a page: a folder it is in, or a separator above it. */
export type TreeStep = SiteFolder | SiteSeparator;

/** The pages of entries in the order a reader meets them: a folder's index first, then its entries. */
export const flattenPages = (entries: readonly SiteEntry[]): SitePage[] => {
  const out: SitePage[] = [];
  for (const entry of entries) {
    if (isSitePage(entry)) out.push(entry);
    else if (isSiteFolder(entry)) {
      if (entry.index !== undefined) out.push(entry.index);
      out.push(...flattenPages(entry.pages));
    }
  }
  return out;
};

/**
 * The way from the top of `entries` to the page with `file`: each folder it is in, each preceded by
 * the last separator above it in its list, then the separator above the page itself. `undefined`
 * when no page there has the file. A folder whose index is the page ends the way.
 */
export const pathTo = (entries: readonly SiteEntry[], file: string): TreeStep[] | undefined => {
  let separator: SiteSeparator | undefined;
  for (const entry of entries) {
    if (isSitePage(entry)) {
      if (entry.file === file) return separator === undefined ? [] : [separator];
    } else if (isSiteFolder(entry)) {
      const inside = entry.index?.file === file ? [] : pathTo(entry.pages, file);
      if (inside !== undefined) {
        return [...(separator === undefined ? [] : [separator]), entry, ...inside];
      }
    } else if (!isSiteLink(entry)) {
      separator = entry;
    }
  }
  return undefined;
};

/** The folders on the way to a page, the outermost first. */
export const foldersTo = (entries: readonly SiteEntry[], file: string): SiteFolder[] =>
  (pathTo(entries, file) ?? []).filter((step): step is SiteFolder => "title" in step);

/** The entries that share a page's folder with it, the page left out (Fumadocs' `findSiblings`). */
export const siblingsOf = (groups: readonly SiteFolder[], file: string): SiteEntry[] => {
  const folders = foldersTo(groups, file);
  const parent = folders.at(-1);
  if (parent === undefined) return [];
  if (parent.index?.file === file) {
    // The index of a folder sits beside the folder, in the list that holds it.
    const holder = folders.at(-2);
    return (holder === undefined ? groups : holder.pages).filter((entry) => entry !== parent);
  }
  return parent.pages.filter((entry) => !(isSitePage(entry) && entry.file === file));
};

/** One step of the trail above a page, before the language puts its words and addresses in. */
export type TrailStep =
  | { readonly kind: "folder"; readonly folder: SiteFolder }
  | { readonly kind: "separator"; readonly separator: SiteSeparator }
  | { readonly kind: "page"; readonly page: SitePage };

/** Which steps the trail above a page has (Fumadocs' `BreadcrumbOptions`). */
export interface TrailOptions {
  /** The page itself, as the last step. Default `false`, as in Fumadocs. */
  readonly includePage?: boolean;
  /** The separator above a folder or the page, as a step that is only a name. Default `false`. */
  readonly includeSeparator?: boolean;
}

/**
 * The trail above a page: each folder it is in, but the folder whose index is the page itself,
 * as Fumadocs' `getBreadcrumbItemsFromPath` writes it. The root of the documentation, which
 * Fumadocs' `includeRoot` adds, is the host's: it has the address and the words.
 */
export const trailTo = (
  groups: readonly SiteFolder[],
  page: SitePage,
  options: TrailOptions = {},
): TrailStep[] => {
  const path = pathTo(groups, page.file);
  if (path === undefined) return [];
  const steps: TrailStep[] = [];
  for (const step of path) {
    if ("title" in step) {
      // A folder whose index is the page is the page: the page step stands for it.
      if (step.index?.file !== page.file) steps.push({ kind: "folder", folder: step });
    } else if (options.includeSeparator === true)
      steps.push({ kind: "separator", separator: step });
  }
  if (options.includePage === true) steps.push({ kind: "page", page });
  return steps;
};

/**
 * Whether a folder starts open, as Fumadocs' `SidebarFolder` decides: always when it cannot fold,
 * when it holds the page being read, then as it says, then when it is no deeper than
 * `defaultOpenLevel` (a group is depth 1).
 */
export const startsOpen = (
  folder: Pick<SiteFolder, "collapsible" | "defaultOpen">,
  { depth, active, defaultOpenLevel }: { depth: number; active: boolean; defaultOpenLevel: number },
): boolean =>
  folder.collapsible === false || active || (folder.defaultOpen ?? defaultOpenLevel >= depth);

/** Whether a link goes to another site, as Fumadocs' `Link` decides when it is not told. */
export const isExternalHref = (href: string): boolean => {
  if (href.startsWith("//")) return true;
  // A scheme: a letter, then letters, digits, `+`, `-` or `.`, then a colon.
  const colon = href.indexOf(":");
  if (colon < 1) return false;
  for (let at = 0; at < colon; at++) {
    const ch = href.charAt(at);
    const letter = (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
    if (!letter && (at === 0 || !((ch >= "0" && ch <= "9") || "+-.".includes(ch)))) return false;
  }
  return true;
};

/** Whether a link of the sidebar opens in a new tab: as it says, or when it goes to another site. */
export const linkIsExternal = (link: SiteLink): boolean =>
  link.external ?? isExternalHref(link.href);

/**
 * Every title of entries that a translation names (`translations.groups`): the folders' titles, the
 * separators and the links' labels, each once, in the order of the sidebar.
 */
export const titlesOf = (entries: readonly SiteEntry[]): string[] => {
  const titles = new Set<string>();
  const walk = (list: readonly SiteEntry[]) => {
    for (const entry of list) {
      if (isSiteFolder(entry)) {
        titles.add(entry.title);
        walk(entry.pages);
      } else if (isSiteLink(entry)) titles.add(entry.label);
      else if (!isSitePage(entry)) titles.add(entry.separator);
    }
  };
  walk(entries);
  return [...titles];
};
