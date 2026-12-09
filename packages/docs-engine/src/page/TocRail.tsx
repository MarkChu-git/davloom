import { useEffect, useState, type ReactNode } from "react";

/** One heading of the page, as the outline lists it. */
export interface TocItem {
  id: string;
  label: string;
  level: number;
}

/** A row of the tree: a link to a heading, and the rows of the lesser headings under it. */
export interface TocTreeItem {
  label: string;
  value: string;
  href: string;
  children?: TocTreeItem[];
}

/** What the tree of the rail is drawn from: the tree, the heading the reader is at, and the landmark's name. */
export interface TocTreeProps {
  items: TocTreeItem[];
  /** The `value` of the row the reader is at, none when the page has no headings. */
  value: string | undefined;
  label: string;
}

/** The first heading level the list shows, one step in from the page's title. */
const FIRST_LEVEL = 2;

/**
 * The index of the heading the reader is in: the last one whose top is at or above `line`, or the first
 * when none is, and nothing when there are no headings. `tops` are the headings' distances from the top of
 * the window, in page order.
 */
export const currentIndex = (tops: readonly number[], line: number): number | null => {
  if (tops.length === 0) {
    return null;
  }
  let found = 0;
  for (const [index, top] of tops.entries()) {
    if (top <= line) {
      found = index;
    }
  }
  return found;
};

/**
 * How far a heading is from where a link to it lands it: its scroll margin and the page's scroll
 * padding, or `offset` when it has neither. At 0 or below the reader has reached it.
 */
const px = (value: string): number => {
  const length = Number.parseFloat(value);
  return Number.isFinite(length) ? length : 0;
};

const distanceToLanding = (id: string, offset: number): number => {
  const heading = document.getElementById(id);
  if (heading === null) return Number.POSITIVE_INFINITY;
  const landing =
    px(getComputedStyle(heading).scrollMarginTop) +
    px(getComputedStyle(document.documentElement).scrollPaddingTop);
  return heading.getBoundingClientRect().top - (landing > 0 ? landing : offset);
};

/** The heading the reader is at, as the page scrolls: the last one a link would have landed above. */
export const useActiveHeading = (ids: readonly string[], offset: number): number | null => {
  const [active, setActive] = useState<number | null>(ids.length === 0 ? null : 0);
  // The list is the same while its ids are, so the scroll listener is not set again for each render.
  const key = ids.join("\n");
  useEffect(() => {
    const list = key === "" ? [] : key.split("\n");
    const update = () => {
      const tops = list.map((id) => distanceToLanding(id, offset));
      // A page scrolled to its end marks the last heading, even when it is too near the end to reach the line.
      const atEnd =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      setActive(
        atEnd && list.length > 0 && window.scrollY > 0 ? list.length - 1 : currentIndex(tops, 1),
      );
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [key, offset]);
  return active;
};

/** A section of the tree: a heading and the lesser headings under it. */
export const treeOf = (items: readonly TocItem[]): TocTreeItem[] => {
  const tree: TocTreeItem[] = [];
  for (const item of items) {
    if (item.level < FIRST_LEVEL) {
      continue;
    }
    const last = tree.at(-1);
    if (item.level === FIRST_LEVEL || last === undefined) {
      tree.push({ label: item.label, value: item.id, href: `#${item.id}` });
    } else {
      last.children = [
        ...(last.children ?? []),
        { label: item.label, value: item.id, href: `#${item.id}` },
      ];
    }
  }
  return tree;
};

/**
 * The headings of the page as a tree that follows the one the reader is in. It finds the tree, the
 * heading and the page's scroll; the host's `renderTree` draws it (`apps/site` draws a branching
 * menu).
 */
export const TocRail = ({
  items,
  offset,
  label,
  renderTree,
}: {
  items: readonly TocItem[];
  /** How far below the top of the window a heading lands, for a heading with no scroll margin. */
  offset: number;
  label: string;
  renderTree: (props: TocTreeProps) => ReactNode;
}) => {
  const shown = items.filter((item) => item.level >= FIRST_LEVEL);
  const active = useActiveHeading(
    shown.map((item) => item.id),
    offset,
  );
  return renderTree({
    items: treeOf(shown),
    value: active === null ? undefined : shown[active]?.id,
    label,
  });
};
