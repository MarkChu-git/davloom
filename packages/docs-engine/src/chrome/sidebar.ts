import type { IconType } from "@astryxdesign/core/Icon";
import {
  isSiteFolder,
  isSiteLink,
  isSitePage,
  type SiteEntry,
  type SiteFolder,
} from "../site/config";
import type { SiteNav } from "../site/nav";
import { flattenPages, linkIsExternal, startsOpen } from "../site/tree";
import type { DocsNavEntry } from "./nav";

// The entries of a documentation's sidebar from its description: the groups, folders, pages,
// separators and links of `defineDocsSite`, in a language, with the page being read marked and the
// folders open as Fumadocs opens them. Plain data, so a host adds its own entries around them.

/** What `docsSidebarEntries` takes besides the site's navigation. */
export interface DocsSidebarInput<L extends string> {
  /** The page being read, or the file of one, or nothing on a page that is none of them. */
  readonly current: { readonly file: string } | undefined;
  readonly locale: L;
  /**
   * The icons the description names (`icon: "book"`), by name. A name with no icon here is an
   * error, so a misspelt one is found when the page is built, not by a reader.
   */
  readonly icons?: Readonly<Record<string, IconType>>;
}

/** The entries of the sidebar for a page in a language, in the order of the description. */
export const docsSidebarEntries = <L extends string>(
  nav: SiteNav<L>,
  { current, locale, icons = {} }: DocsSidebarInput<L>,
): DocsNavEntry[] => {
  const defaultOpenLevel = nav.site.sidebar?.defaultOpenLevel ?? 0;
  const iconOf = (name: string | undefined): IconType | undefined => {
    if (name === undefined) return undefined;
    if (!Object.hasOwn(icons, name)) throw new Error(`The sidebar has no icon named "${name}"`);
    return icons[name];
  };
  const isOpen = (file: string) => file === current?.file;
  const holdsCurrent = (folder: SiteFolder) =>
    current !== undefined && flattenPages([folder]).some((page) => page.file === current.file);

  const entryOf = (entry: SiteEntry, depth: number): DocsNavEntry => {
    if (isSitePage(entry)) {
      return {
        label: nav.pageText(entry, locale).label,
        href: nav.docPath(entry, locale),
        isCurrent: isOpen(entry.file),
        icon: iconOf(entry.icon),
      };
    }
    if (isSiteLink(entry)) {
      const external = linkIsExternal(entry);
      return {
        label: nav.groupTitle(entry.label, locale),
        // An address of this site stays in the language being read.
        href: external ? entry.href : nav.locales.withLocale(entry.href, locale),
        isCurrent: false,
        icon: iconOf(entry.icon),
        external,
      };
    }
    if (isSiteFolder(entry)) return folderOf(entry, depth + 1);
    return { separator: nav.groupTitle(entry.separator, locale) };
  };

  const folderOf = (
    folder: SiteFolder,
    depth: number,
    collapsible = folder.collapsible !== false,
  ): DocsNavEntry => ({
    folder: nav.groupTitle(folder.title, locale),
    href: folder.index === undefined ? undefined : nav.docPath(folder.index, locale),
    isCurrent: folder.index !== undefined && isOpen(folder.index.file),
    icon: iconOf(folder.icon),
    items: folder.pages.map((entry) => entryOf(entry, depth)),
    collapsible,
    defaultOpen: startsOpen(
      { collapsible, defaultOpen: folder.defaultOpen },
      { depth, active: holdsCurrent(folder), defaultOpenLevel },
    ),
  });

  // A group is a titled section, always open. One that folds, has an index page or an icon is a
  // folder at the top instead, which folds only when it says so.
  return nav.groups.map((group) =>
    group.collapsible === true || group.index !== undefined || group.icon !== undefined
      ? folderOf(group, 1, group.collapsible === true)
      : {
          title: nav.groupTitle(group.title, locale),
          items: group.pages.map((entry) => entryOf(entry, 1)),
        },
  );
};
