import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { VStack } from "@astryxdesign/core/Layout";
import { Markdown } from "@astryxdesign/core/Markdown";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import type { CardItem } from "./structure";

const styles = stylex.create({
  grid: {
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 16rem), 1fr))",
    marginBlock: spacingVars["--spacing-4"],
  },
});

const Body = ({ item }: { item: CardItem }) => (
  <VStack gap={1}>
    <Text type="large" weight="semibold">
      {item.title}
    </Text>
    {item.content === undefined ? (
      item.description === "" ? null : (
        <Text color="secondary">
          <Markdown display="inline">{item.description}</Markdown>
        </Text>
      )
    ) : (
      <Text color="secondary">{item.content}</Text>
    )}
  </VStack>
);

/** Links with a line on each, as a grid of cards the whole of which is the link (Fumadocs' Cards). */
export const CardGrid = ({ items }: { items: readonly CardItem[] }) => (
  <Grid gap={4} xstyle={styles.grid}>
    {items.map((item) =>
      item.href === undefined ? (
        <Card key={item.title} variant="muted" padding={5}>
          <Body item={item} />
        </Card>
      ) : (
        <ClickableCard
          key={item.title}
          label={item.title}
          href={item.href}
          variant="muted"
          padding={5}
        >
          <Body item={item} />
        </ClickableCard>
      ),
    )}
  </Grid>
);
