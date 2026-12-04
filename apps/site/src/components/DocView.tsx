import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Markdown } from "@astryxdesign/core/Markdown";
import { Outline, useOutlineFromMarkdown } from "@astryxdesign/core/Outline";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useMemo } from "react";
import { sourceOf } from "../content/docs";
import { docPath, editUrl, groupOf, neighbours, rewriteLinks, type DocPage } from "../content/nav";
import { SiteShell } from "./SiteShell";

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

const PageLink = ({
  page,
  direction,
}: {
  page: DocPage | undefined;
  direction: "Previous" | "Next";
}) =>
  page === undefined ? null : (
    <VStack gap={1} align={direction === "Next" ? "end" : "start"}>
      <Text type="supporting">{direction}</Text>
      <Link href={docPath(page)} type="large">
        {page.label}
      </Link>
    </VStack>
  );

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
          <Markdown contentWidth="100%">{markdown}</Markdown>
          <Divider />
          <HStack hAlign="between" gap={4}>
            <PageLink page={previous} direction="Previous" />
            <PageLink page={next} direction="Next" />
          </HStack>
          <HStack>
            <Button
              label="Edit this page on GitHub"
              variant="ghost"
              size="sm"
              href={editUrl(page)}
              target="_blank"
              rel="noopener noreferrer"
            />
          </HStack>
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
