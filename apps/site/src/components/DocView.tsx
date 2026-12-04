import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Markdown } from "@astryxdesign/core/Markdown";
import { Outline, useOutlineFromMarkdown } from "@astryxdesign/core/Outline";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useMemo } from "react";
import { toml } from "@astryxdesign/core/CodeBlock/languages/toml";
import { sourceOf } from "../content/docs";
import { docPath, editUrl, groupOf, neighbours, rewriteLinks, type DocPage } from "../content/nav";
import { GithubMark } from "./GithubMark";
import { shell } from "../content/shell";
import { SiteShell } from "./SiteShell";

/** What a fence in the documentation may name, besides the languages Astryx knows. */
const CODE_LANGUAGES = [shell, toml];

const OUTLINE_BREAKPOINT = "@media (max-width: 1180px)";

const styles = stylex.create({
  layout: {
    width: "100%",
    maxWidth: "76rem",
    marginInline: "auto",
    paddingInline: spacingVars["--spacing-6"],
    paddingBlock: spacingVars["--spacing-8"],
    boxSizing: "border-box",
    alignItems: "flex-start",
  },
  article: { flex: 1, minWidth: 0, maxWidth: "46rem" },
  rail: {
    position: "sticky",
    top: spacingVars["--spacing-8"],
    width: "14rem",
    flexShrink: 0,
    display: { default: "block", [OUTLINE_BREAKPOINT]: "none" },
  },
});

/** The page before or after this one, as a card the whole of which is the link. */
const PageLink = ({
  page,
  direction,
}: {
  page: DocPage | undefined;
  direction: "Previous" | "Next";
}) => {
  if (page === undefined) return <span />;
  const isNext = direction === "Next";
  return (
    <ClickableCard
      label={`${direction}: ${page.label}`}
      href={docPath(page)}
      variant="muted"
      padding={5}
    >
      <VStack gap={1} align={isNext ? "end" : "start"}>
        <HStack gap={1} align="center">
          {isNext ? null : <Icon icon={ArrowLeft} size="xsm" color="secondary" />}
          <Text type="supporting" color="secondary">
            {direction}
          </Text>
          {isNext ? <Icon icon={ArrowRight} size="xsm" color="secondary" /> : null}
        </HStack>
        <Heading level={4}>{page.label}</Heading>
      </VStack>
    </ClickableCard>
  );
};

/** One page of the documentation: its Markdown, the table of contents beside it, and the way on. */
export const DocView = ({ page }: { page: DocPage }) => {
  const markdown = useMemo(() => rewriteLinks(page.file, sourceOf(page)), [page]);
  const items = useOutlineFromMarkdown(markdown);
  const { previous, next } = neighbours(page);
  const group = groupOf(page);
  return (
    <SiteShell withSidebar current={page} section="docs">
      <HStack gap={10} xstyle={styles.layout}>
        <VStack gap={6} xstyle={styles.article}>
          <Text type="supporting" color="accent">
            {group?.title}
          </Text>
          <Markdown contentWidth="100%" codeLanguages={CODE_LANGUAGES}>
            {markdown}
          </Markdown>
          <HStack>
            <Button
              label="Edit this page on GitHub"
              variant="ghost"
              size="sm"
              icon={<GithubMark />}
              href={editUrl(page)}
              target="_blank"
              rel="noopener noreferrer"
            />
          </HStack>
          <Grid columns={2} gap={4}>
            <PageLink page={previous} direction="Previous" />
            <PageLink page={next} direction="Next" />
          </Grid>
        </VStack>
        <VStack gap={3} xstyle={styles.rail}>
          <Text type="label" color="secondary">
            On this page
          </Text>
          <Outline items={items.filter((item) => item.level > 1)} density="compact" />
        </VStack>
      </HStack>
    </SiteShell>
  );
};
