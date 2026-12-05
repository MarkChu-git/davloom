import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Markdown } from "@astryxdesign/core/Markdown";
import { Outline, useOutlineFromMarkdown } from "@astryxdesign/core/Outline";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useMemo } from "react";
import { anchorIn, sourceOf } from "../content/docs";
import { docPath, editUrl, groupOf, neighbours, rewriteLinks, type DocPage } from "../content/nav";
import { GithubMark } from "./GithubMark";
import { useT } from "../i18n/context";
import { groupTitle, pageText } from "../i18n/messages/content";
import { CODE_LANGUAGES, DocCode } from "./DocCode";
import { Pager } from "./Pager";
import { docsNavigation } from "./Sidebars";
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
  // A ghost button has 12px of space before its icon: the button is pulled out by that, so the icon
  // starts at the edge of the text above it, not 12px in.
  flush: { marginInlineStart: `calc(${spacingVars["--spacing-3"]} * -1)` },
  article: { flex: 1, minWidth: 0, maxWidth: "46rem" },
  rail: {
    position: "sticky",
    top: spacingVars["--spacing-8"],
    width: "14rem",
    flexShrink: 0,
    display: { default: "block", [OUTLINE_BREAKPOINT]: "none" },
  },
});

/** One page of the documentation: its Markdown, the table of contents beside it, and the way on. */
export const DocView = ({ page }: { page: DocPage }) => {
  const t = useT();
  const { locale } = t;
  const markdown = useMemo(
    () => rewriteLinks(page.file, sourceOf(page, locale), locale, anchorIn(locale)),
    [page, locale],
  );
  const items = useOutlineFromMarkdown(markdown);
  const { previous, next } = neighbours(page);
  const group = groupOf(page);
  const target = (other: DocPage) => ({
    label: pageText(other, locale).label,
    href: docPath(other, locale),
  });
  return (
    <SiteShell navigation={docsNavigation(page, locale)} section="docs">
      <HStack gap={10} xstyle={styles.layout}>
        <VStack gap={6} xstyle={styles.article}>
          <Text type="supporting" color="accent">
            {group === undefined ? undefined : groupTitle(group.title, locale)}
          </Text>
          <Markdown
            contentWidth="100%"
            codeLanguages={CODE_LANGUAGES}
            components={{ code: DocCode }}
          >
            {markdown}
          </Markdown>
          <HStack xstyle={styles.flush}>
            <Button
              label={t("doc.edit")}
              variant="ghost"
              size="sm"
              icon={<GithubMark />}
              href={editUrl(page, locale)}
              target="_blank"
              rel="noopener noreferrer"
            />
          </HStack>
          <Pager
            previous={previous === undefined ? undefined : target(previous)}
            next={next === undefined ? undefined : target(next)}
          />
        </VStack>
        <VStack gap={3} xstyle={styles.rail}>
          <Text type="label" color="secondary">
            {t("doc.onThisPage")}
          </Text>
          <Outline
            items={items.filter((item) => item.level > 1)}
            label={t("doc.onThisPage")}
            // A heading lands 80px below the top of the window, clear of the bar; the outline marks
            // the one at that line, so the section a link goes to is the one it marks.
            offset={80}
            density="compact"
          />
        </VStack>
      </HStack>
    </SiteShell>
  );
};
