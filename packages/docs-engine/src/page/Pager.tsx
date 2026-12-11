import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import * as stylex from "@stylexjs/stylex";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEngineT } from "../i18n/context";

const styles = stylex.create({
  // Side by side while two cards fit a row, one above the other on a narrow phone.
  // Left out on paper, where they lead nowhere.
  cards: {
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 14rem), 1fr))",
    // The Grid draws itself as a grid; a style given here replaces that, so it is said again.
    display: { default: "grid", "@media print": "none" },
  },
});

export interface PagerTarget {
  readonly label: string;
  readonly href: string;
  /** A line under the label on the card, such as what the page says in a sentence. */
  readonly description?: string;
}

/** The page before or after this one, as a card the whole of which is the link. */
const PageLink = ({
  target,
  direction,
}: {
  target: PagerTarget | undefined;
  direction: "previous" | "next";
}) => {
  const t = useEngineT();
  if (target === undefined) return <span />;
  const isNext = direction === "next";
  const word = t(isNext ? "pager.next" : "pager.previous");
  return (
    <ClickableCard
      label={t("pager.link", { direction: word, label: target.label })}
      href={target.href}
      variant="muted"
      padding={5}
    >
      <VStack gap={1} align={isNext ? "end" : "start"}>
        <HStack gap={1} align="center">
          {isNext ? null : <Icon icon={ArrowLeft} size="xsm" color="secondary" />}
          <Text type="supporting" color="secondary">
            {word}
          </Text>
          {isNext ? <Icon icon={ArrowRight} size="xsm" color="secondary" /> : null}
        </HStack>
        <Text type="large" weight="semibold">
          {target.label}
        </Text>
        {target.description === undefined ? null : (
          <Text type="supporting" color="secondary" justify={isNext ? "end" : "start"}>
            {target.description}
          </Text>
        )}
      </VStack>
    </ClickableCard>
  );
};

/** Two cards, the page before on the left and the page after on the right. */
export const Pager = ({
  previous,
  next,
}: {
  previous: PagerTarget | undefined;
  next: PagerTarget | undefined;
}) => (
  <Grid gap={4} xstyle={styles.cards}>
    <PageLink target={previous} direction="previous" />
    <PageLink target={next} direction="next" />
  </Grid>
);
