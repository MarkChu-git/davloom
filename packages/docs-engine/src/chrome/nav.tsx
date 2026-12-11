import { Icon, type IconType } from "@astryxdesign/core/Icon";
import { SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { useState, type AnchorHTMLAttributes, type ReactNode } from "react";
import { useEngineT } from "../i18n/context";

/** Where a link of the top bar shows (Fumadocs' `on`): the bar, a phone's menu, or both. */
export type DocsTopLinkPlacement = "nav" | "menu" | "all";

/**
 * When a link of the top bar is marked as the section the page is in (Fumadocs' `active`): at its
 * own address, at its address and every address below it, or never.
 */
export type DocsTopLinkActive = "url" | "nested-url" | "none";

/** A link of the page's top bar, which a phone's menu lists too. */
export interface DocsTopLink {
  readonly label: string;
  readonly href: string;
  /**
   * The link to the section of the site the page is in. Without it the shell decides from the
   * page's address and `active`.
   */
  readonly isSelected?: boolean;
  /** How the shell decides `isSelected` from the page's address when it is not given. Default `url`. */
  readonly active?: DocsTopLinkActive;
  /** Where the link shows. Default `all`. */
  readonly on?: DocsTopLinkPlacement;
  /** Opens in a new tab, with an icon that says so. Default: when the address is on another site. */
  readonly external?: boolean;
  /** An icon before the label. */
  readonly icon?: IconType;
}

/** A page in the sidebar, or a link to an address that is no page. */
export interface DocsNavItem {
  readonly label: string;
  readonly href: string;
  /** The page that is open. */
  readonly isCurrent: boolean;
  /** Shown after the label, such as the method of an API operation. */
  readonly endContent?: ReactNode;
  /** An icon before the label. */
  readonly icon?: IconType;
  /** Opens in a new tab, with an icon after the label that says so. */
  readonly external?: boolean;
}

/** A folder of the sidebar that a reader can open and close (Fumadocs' `Folder` node). */
export interface DocsNavFolder {
  readonly folder: string;
  /** The page the folder's title opens, its index; without one the title only folds the folder. */
  readonly href?: string;
  /** The folder's index is the page that is open. */
  readonly isCurrent?: boolean;
  readonly icon?: IconType;
  readonly items: readonly DocsNavEntry[];
  /** Whether a reader can fold it. Default `true`; `false` keeps it open. */
  readonly collapsible?: boolean;
  /** Whether it starts open. The engine's `docsSidebarEntries` decides it as Fumadocs does. */
  readonly defaultOpen: boolean;
}

/** A label above the entries after it, up to the next one (Fumadocs' `Separator` node). */
export interface DocsNavSeparator {
  readonly separator: string;
}

/** A titled group of the sidebar. */
export interface DocsNavSection {
  readonly title: string;
  readonly items: readonly DocsNavEntry[];
}

/** An entry of the sidebar. */
export type DocsNavEntry = DocsNavItem | DocsNavSection | DocsNavFolder | DocsNavSeparator;

/** The sidebar of a page: what its landmark is called, and the pages in it. */
export interface DocsNavigation {
  readonly label: string;
  readonly entries: readonly DocsNavEntry[];
  /**
   * Shown above the entries (Fumadocs' `sidebar.banner`), on a phone at the top of its menu. The
   * shell hydrates it after the frame. A part whose code loads apart (`lazyOptional`) and has not
   * come by then is drawn again from nothing, or holds up the move, when the reader moves to another
   * page before it comes: start loading its code early (`preload`).
   */
  readonly banner?: ReactNode;
  /**
   * Shown below the entries (Fumadocs' `sidebar.footer`), on a phone at the end of its menu. Hydrated
   * as `banner` is, with the same limit for code that loads apart.
   */
  readonly footer?: ReactNode;
}

/** The link of an entry that opens in a new tab, as Fumadocs' `Link` renders an external one. */
export const NewTabLink = (props: AnchorHTMLAttributes<HTMLAnchorElement>) => (
  <a {...props} target="_blank" rel="noopener noreferrer" />
);

/** The icon after the label of a link that opens in a new tab, with words for a screen reader. */
export const NewTabMark = () => {
  const t = useEngineT();
  return <Icon icon="externalLink" size="sm" color="secondary" label={t("nav.newTab")} />;
};

/** A row that is a link: to a page of the site, or, in a new tab, to another site. */
export const NavLinkRow = ({
  label,
  href,
  isSelected,
  icon,
  external,
  endContent,
}: {
  label: string;
  href: string;
  isSelected: boolean;
  icon?: IconType;
  external?: boolean;
  endContent?: ReactNode;
}) => (
  <SideNavItem
    label={label}
    href={href}
    isSelected={isSelected}
    icon={icon}
    as={external === true ? NewTabLink : undefined}
    endContent={
      external === true ? (
        <>
          {endContent}
          <NewTabMark />
        </>
      ) : (
        endContent
      )
    }
  />
);

const Item = ({ item }: { item: DocsNavItem }) => (
  <NavLinkRow
    label={item.label}
    href={item.href}
    isSelected={item.isCurrent}
    icon={item.icon}
    external={item.external}
    endContent={item.endContent}
  />
);

/**
 * A folder that opens and closes. It starts as `defaultOpen` says, and opens again when a move to
 * another page makes it hold the page that is open, as Fumadocs' `SidebarFolder` does. The change
 * is made while rendering, as React advises for state that follows a prop.
 */
const Folder = ({ folder }: { folder: DocsNavFolder }) => {
  const [open, setOpen] = useState(folder.defaultOpen);
  const [startedOpen, setStartedOpen] = useState(folder.defaultOpen);
  if (folder.defaultOpen !== startedOpen) {
    setStartedOpen(folder.defaultOpen);
    if (folder.defaultOpen) setOpen(true);
  }
  const collapsible = folder.collapsible !== false;
  return (
    <SideNavItem
      label={folder.folder}
      href={folder.href}
      isSelected={folder.isCurrent === true}
      icon={folder.icon}
      collapsible={
        collapsible ? { isCollapsed: !open, onCollapsedChange: (shut) => setOpen(!shut) } : false
      }
    >
      <Entries entries={folder.items} />
    </SideNavItem>
  );
};

const isSection = (entry: DocsNavEntry): entry is DocsNavSection => "title" in entry;
const isFolder = (entry: DocsNavEntry): entry is DocsNavFolder => "folder" in entry;
const isSeparator = (entry: DocsNavEntry): entry is DocsNavSeparator => "separator" in entry;

const keyOf = (entry: DocsNavEntry): string =>
  isSection(entry)
    ? entry.title
    : isFolder(entry)
      ? `folder:${entry.folder}`
      : isSeparator(entry)
        ? `separator:${entry.separator}`
        : entry.href;

/**
 * Keys for the entries of one list, in order: each entry's own key, and for a second entry with the
 * same key (two folders with one title, a link to a page also listed) that key and its place among
 * them. A folder keeps its key, and so whether it is open, while other entries come and go.
 */
const keysInOrder = () => {
  const seen = new Map<string, number>();
  return (entry: DocsNavEntry): string => {
    const key = keyOf(entry);
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return count === 1 ? key : `${key}#${count}`;
  };
};

/** A row of its own: a page or a link, or a folder. */
const Entry = ({ entry }: { entry: DocsNavItem | DocsNavFolder }) =>
  isFolder(entry) ? <Folder folder={entry} /> : <Item item={entry} />;

/** A titled group: a section with its entries, or a separator with the entries after it. */
const titled = (key: string, title: string, entries: readonly DocsNavEntry[]) => (
  <SideNavSection key={key} title={title}>
    <Entries entries={entries} />
  </SideNavSection>
);

/**
 * Entries in a list: a separator becomes a titled group of the entries after it, up to the next
 * one, so its label names them for a screen reader as it does on the screen.
 */
const Entries = ({ entries }: { entries: readonly DocsNavEntry[] }) => {
  const out: ReactNode[] = [];
  const keyFor = keysInOrder();
  let under: { readonly separator: DocsNavSeparator; readonly entries: DocsNavEntry[] } | undefined;
  const closeSeparator = () => {
    if (under === undefined) return;
    out.push(titled(keyFor(under.separator), under.separator.separator, under.entries));
    under = undefined;
  };
  for (const entry of entries) {
    if (isSeparator(entry)) {
      closeSeparator();
      under = { separator: entry, entries: [] };
    } else if (under !== undefined) {
      under.entries.push(entry);
    } else if (isSection(entry)) {
      out.push(titled(keyFor(entry), entry.title, entry.items));
    } else {
      out.push(<Entry key={keyFor(entry)} entry={entry} />);
    }
  }
  closeSeparator();
  return <>{out}</>;
};

/** A run of entries, never empty. */
type Run = [DocsNavEntry, ...DocsNavEntry[]];

/** The entries in runs: titled groups together, and the other entries together. */
const runsOf = (entries: readonly DocsNavEntry[]): Run[] => {
  const runs: Run[] = [];
  for (const entry of entries) {
    const last = runs.at(-1);
    if (last !== undefined && isSection(last[0]) === isSection(entry)) last.push(entry);
    else runs.push([entry]);
  }
  return runs;
};

/**
 * A run of titled groups is one child and a run of other entries is another, so the identifiers
 * React hands out inside the sidebar (`useId`) stay what they were when the pages and groups were
 * written out by hand, and the prerendered pages do not change.
 */
const blocksOf = (entries: readonly DocsNavEntry[]): ReactNode[] => {
  const keyFor = keysInOrder();
  return runsOf(entries).map((run) => {
    const [first] = run;
    if (isSection(first)) {
      return run.map((entry) => <Entries key={keyFor(entry)} entries={[entry]} />);
    }
    return run.length === 1 && !isSeparator(first) ? (
      <Entry key={keyFor(first)} entry={first} />
    ) : (
      <Entries key={keyFor(first)} entries={run} />
    );
  });
};

/** The rows of a sidebar. They sit in the sidebar of a wide window and in the menu of a phone. */
export const NavEntries = ({ entries }: { entries: readonly DocsNavEntry[] }) => {
  const blocks = blocksOf(entries);
  return <>{blocks.length === 1 ? blocks[0] : blocks}</>;
};
