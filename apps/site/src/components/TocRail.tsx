import { TocRail as TocFollower, type TocItem } from "@davloom/docs-engine/page";
import BranchedMenu from "../effects/BranchedMenu";

/**
 * The headings of the page as a tree that branches to the one the reader is in. The engine finds
 * the tree and the heading the reader is at; the branching menu, which is third-party code that
 * stays in this site (THIRD_PARTY.md), draws it and this chooses its settings.
 */
export const TocRail = ({
  items,
  offset,
  label,
}: {
  items: readonly TocItem[];
  offset: number;
  label: string;
}) => (
  <TocFollower
    items={items}
    offset={offset}
    label={label}
    renderTree={(tree) => (
      <BranchedMenu
        items={tree.items}
        value={tree.value}
        label={tree.label}
        color="var(--color-text-primary)"
        accentColor="var(--color-text-primary)"
        lineColor="var(--color-border-emphasized)"
        width={224}
        rowHeight={32}
        indent={32}
        trunk={10}
        radius={8}
        fontSize={13}
      />
    )}
  />
);
