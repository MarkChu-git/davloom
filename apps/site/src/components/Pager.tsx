import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useT } from "../i18n/context";

export interface PagerTarget {
  readonly label: string;
  readonly href: string;
}

/** The page before or after this one, as a card the whole of which is the link. */
const PageLink = ({
  target,
  direction,
}: {
  target: PagerTarget | undefined;
  direction: "previous" | "next";
}) => {
  const t = useT();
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
        <Heading level={4}>{target.label}</Heading>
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
  <Grid columns={2} gap={4}>
    <PageLink target={previous} direction="previous" />
    <PageLink target={next} direction="next" />
  </Grid>
);
