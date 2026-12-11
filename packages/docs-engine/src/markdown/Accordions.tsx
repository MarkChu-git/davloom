import { Collapsible, CollapsibleGroup } from "@astryxdesign/core/Collapsible";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useState, type ReactNode } from "react";
import { usePrinting } from "./printing";

const styles = stylex.create({
  group: { marginBlock: spacingVars["--spacing-4"] },
});

export interface AccordionItem {
  readonly title: string;
  readonly open: boolean;
  readonly content: ReactNode;
}

/**
 * Sections that open and close, with a rule between them (Fumadocs' Accordions). On paper, every
 * section prints open; what the reader had open and closed comes back after, and nothing inside a
 * section is drawn anew, since only the group's open sections change.
 */
export const Accordions = ({
  items,
  type = "multiple",
}: {
  items: readonly AccordionItem[];
  type?: "single" | "multiple";
}) => {
  const printing = usePrinting();
  const [chosen, setChosen] = useState<readonly string[]>(() =>
    items.filter((item) => item.open).map((item) => item.title),
  );
  // A group of one open section opens the first written open, as before.
  const reader = type === "single" ? chosen.slice(0, 1) : chosen;
  return (
    <CollapsibleGroup
      hasDividers
      type={type}
      value={printing ? items.map((item) => item.title) : [...reader]}
      onChange={(value) =>
        setChosen(typeof value === "string" ? (value === "" ? [] : [value]) : value)
      }
      xstyle={styles.group}
    >
      {items.map((item) => (
        <Collapsible
          key={item.title}
          value={item.title}
          trigger={<Text weight="semibold">{item.title}</Text>}
        >
          {item.content}
        </Collapsible>
      ))}
    </CollapsibleGroup>
  );
};
