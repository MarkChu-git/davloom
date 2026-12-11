import { Tab, TabList } from "@astryxdesign/core/TabList";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Fragment, useId, type ReactNode } from "react";
import { usePrinting } from "./printing";
import { useTabChoice } from "./tabStore";

const styles = stylex.create({
  tabs: { marginBlock: spacingVars["--spacing-4"] },
  panel: { paddingBlockStart: spacingVars["--spacing-3"] },
  // On paper every panel prints under its own label, so the row of tabs is left out.
  // A style given here replaces the list's own `flex`, so it is said again.
  list: { display: { default: "flex", "@media print": "none" } },
  label: { paddingBlockStart: spacingVars["--spacing-3"] },
});

export interface TabItem {
  readonly label: string;
  readonly content: ReactNode;
}

/**
 * Tabs whose choice is kept: another set of tabs with the same `group` (by default, the same
 * labels) opens on it too, now and on the next page. On paper, every tab prints, each under its
 * label; the chosen panel stays as it is (nothing in it is drawn anew), the others join it while
 * the page prints. With `printsChoiceOnly`, only the chosen tab prints, under its label: one
 * example in the reader's language rather than the same example in each.
 */
export const PersistedTabs = ({
  group,
  items,
  printsChoiceOnly = false,
}: {
  group: string;
  items: readonly TabItem[];
  printsChoiceOnly?: boolean;
}) => {
  const id = useId();
  const [selected, select] = useTabChoice(
    group,
    items.map((item) => item.label),
  );
  const panelId = (label: string) => `${id}-${items.findIndex((item) => item.label === label)}`;
  const printing = usePrinting();
  return (
    <VStack xstyle={styles.tabs}>
      <TabList value={selected} onChange={select} role="tablist" hasDivider xstyle={styles.list}>
        {items.map((item) => (
          <Tab
            key={item.label}
            value={item.label}
            label={item.label}
            panelId={panelId(item.label)}
          />
        ))}
      </TabList>
      {items.map((item) =>
        item.label === selected || (printing && !printsChoiceOnly) ? (
          <Fragment key={item.label}>
            {printing ? (
              <Text weight="semibold" xstyle={styles.label}>
                {item.label}
              </Text>
            ) : null}
            <VStack
              role={item.label === selected ? "tabpanel" : undefined}
              id={item.label === selected ? panelId(item.label) : undefined}
              xstyle={styles.panel}
            >
              {item.content}
            </VStack>
          </Fragment>
        ) : null,
      )}
    </VStack>
  );
};
