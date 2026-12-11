import { Collapsible, CollapsibleGroup } from "@astryxdesign/core/Collapsible";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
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
 * section prints open: its title, then its content.
 */
export const Accordions = ({
  items,
  type = "multiple",
}: {
  items: readonly AccordionItem[];
  type?: "single" | "multiple";
}) => {
  const printing = usePrinting();
  const open = items.filter((item) => item.open).map((item) => item.title);
  if (printing) {
    return (
      <VStack gap={3} xstyle={styles.group}>
        {items.map((item) => (
          <VStack key={item.title} gap={2}>
            <Text weight="semibold">{item.title}</Text>
            {item.content}
          </VStack>
        ))}
      </VStack>
    );
  }
  return (
    <CollapsibleGroup
      hasDividers
      type={type}
      defaultValue={type === "single" ? open[0] : open}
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
