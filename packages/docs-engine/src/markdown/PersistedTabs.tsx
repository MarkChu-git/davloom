import { Tab, TabList } from "@astryxdesign/core/TabList";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useId, type ReactNode } from "react";
import { usePrinting } from "./printing";
import { useTabChoice } from "./tabStore";

const styles = stylex.create({
  tabs: { marginBlock: spacingVars["--spacing-4"] },
  panel: { paddingBlockStart: spacingVars["--spacing-3"] },
});

export interface TabItem {
  readonly label: string;
  readonly content: ReactNode;
}

/**
 * Tabs whose choice is kept: another set of tabs with the same `group` (by default, the same
 * labels) opens on it too, now and on the next page. On paper, every tab prints, each under its label.
 */
export const PersistedTabs = ({ group, items }: { group: string; items: readonly TabItem[] }) => {
  const id = useId();
  const [selected, select] = useTabChoice(
    group,
    items.map((item) => item.label),
  );
  const panelId = (label: string) => `${id}-${items.findIndex((item) => item.label === label)}`;
  const current = items.find((item) => item.label === selected);
  const printing = usePrinting();
  if (printing) {
    return (
      <VStack gap={3} xstyle={styles.tabs}>
        {items.map((item) => (
          <VStack key={item.label} gap={2}>
            <Text weight="semibold">{item.label}</Text>
            {item.content}
          </VStack>
        ))}
      </VStack>
    );
  }
  return (
    <VStack xstyle={styles.tabs}>
      <TabList value={selected} onChange={select} role="tablist" hasDivider>
        {items.map((item) => (
          <Tab
            key={item.label}
            value={item.label}
            label={item.label}
            panelId={panelId(item.label)}
          />
        ))}
      </TabList>
      <VStack role="tabpanel" id={panelId(selected)} xstyle={styles.panel}>
        {current?.content}
      </VStack>
    </VStack>
  );
};
