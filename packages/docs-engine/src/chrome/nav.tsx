import { SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import type { ReactNode } from "react";

/** A link of the page's top bar, which a phone's menu lists too. */
export interface DocsTopLink {
  readonly label: string;
  readonly href: string;
  /** The link to the section of the site the page is in. */
  readonly isSelected: boolean;
}

/** A page in the sidebar. */
export interface DocsNavItem {
  readonly label: string;
  readonly href: string;
  /** The page that is open. */
  readonly isCurrent: boolean;
  /** Shown after the label, such as the method of an API operation. */
  readonly endContent?: ReactNode;
}

/** A titled group of pages in the sidebar. */
export interface DocsNavSection {
  readonly title: string;
  readonly items: readonly DocsNavItem[];
}

/** A page of the sidebar on its own, or a group of them under a title. */
export type DocsNavEntry = DocsNavItem | DocsNavSection;

/** The sidebar of a page: what its landmark is called, and the pages in it. */
export interface DocsNavigation {
  readonly label: string;
  readonly entries: readonly DocsNavEntry[];
}

const Item = ({ item }: { item: DocsNavItem }) => (
  <SideNavItem
    label={item.label}
    href={item.href}
    isSelected={item.isCurrent}
    endContent={item.endContent}
  />
);

const Section = ({ section }: { section: DocsNavSection }) => (
  <SideNavSection title={section.title}>
    {section.items.map((item) => (
      <Item key={item.href} item={item} />
    ))}
  </SideNavSection>
);

/**
 * A run of titled groups is one child and a lone page is another, so the identifiers React hands
 * out inside the sidebar (`useId`) stay what they were when the pages and groups were written
 * out by hand, and the prerendered pages do not change.
 */
const blocksOf = (entries: readonly DocsNavEntry[]): ReactNode[] => {
  const blocks: ReactNode[] = [];
  let run: ReactNode[] = [];
  const flush = () => {
    if (run.length > 0) {
      blocks.push(run);
      run = [];
    }
  };
  for (const entry of entries) {
    if ("items" in entry) {
      run.push(<Section key={entry.title} section={entry} />);
    } else {
      flush();
      blocks.push(<Item key={entry.href} item={entry} />);
    }
  }
  flush();
  return blocks;
};

/** The rows of a sidebar. They sit in the sidebar of a wide window and in the menu of a phone. */
export const NavEntries = ({ entries }: { entries: readonly DocsNavEntry[] }) => {
  const blocks = blocksOf(entries);
  return <>{blocks.length === 1 ? blocks[0] : blocks}</>;
};
