import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Button } from "@astryxdesign/core/Button";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Outline, useOutlineFromMarkdown } from "@astryxdesign/core/Outline";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import { DocMarkdown, PageHeadings, PageLinks } from "@davloom/docs-engine";
import { headingsOf } from "@davloom/docs-engine/headings";
import * as stylex from "@stylexjs/stylex";
import { useCallback, useMemo } from "react";
import { withLocale } from "../i18n/locale";
import { anchorIn, lastUpdated, sourceOf } from "../content/docs";
import {
  docPath,
  editUrl,
  feedbackUrl,
  groupOf,
  neighbours,
  rewriteLinks,
  type DocPage,
} from "../content/nav";
import { MessageSquareWarning } from "lucide-react";
import { GithubMark } from "./GithubMark";
import { useT } from "../i18n/context";
import { groupTitle, pageText } from "../i18n/messages/content";
import { PageActions } from "./PageActions";
import { Pager } from "./Pager";
import { TocRail } from "./TocRail";
import { docsNavigation } from "./Sidebars";
import { SiteShell } from "./SiteShell";

const OUTLINE_BREAKPOINT = "@media (max-width: 1180px)";

/** A day, written in the reader's language; in UTC, so the prerendered text and the browser's agree. */
const formatDate = (iso: string, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso));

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
  // Under 1180px the rail has no room beside the page, so its list moves above the text.
  folded: {
    display: { default: "none", [OUTLINE_BREAKPOINT]: "block" },
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    borderRadius: radiusVars["--radius-element"],
    backgroundColor: colorVars["--color-background-muted"],
    paddingInline: spacingVars["--spacing-4"],
  },
  // The bar's row: tall enough to tap (44px), the label centred in it, the chevron after it.
  foldedLabel: { minHeight: "2.75rem" },
  // The list inside the bar: it scrolls rather than push the page down when a page has many headings.
  foldedList: {
    maxHeight: "50vh",
    overflowY: "auto",
    // Room inside the scroll box for the keyboard focus ring, which sits outside each link; the negative margin keeps the list as wide as before.
    paddingInline: spacingVars["--spacing-2"],
    marginInline: `calc(-1 * ${spacingVars["--spacing-2"]})`,
    paddingBlockStart: spacingVars["--spacing-2"],
    paddingBlockEnd: spacingVars["--spacing-3"],
  },
  bar: { justifyContent: "space-between", flexWrap: "wrap" },
  rail: {
    position: "sticky",
    // Clear of the bar at the top of the window, as a heading lands (see the list below).
    top: "5rem",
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
  // An example's Markdown sits in a fence, which the pass above leaves alone; its preview needs it.
  const resolveLinks = useCallback(
    (text: string) => rewriteLinks(page.file, text, locale, anchorIn(locale)),
    [page, locale],
  );
  const items = useOutlineFromMarkdown(markdown);
  const headings = useMemo(() => headingsOf(markdown), [markdown]);
  const { previous, next } = neighbours(page);
  const updated = lastUpdated(page, locale);
  const group = groupOf(page);
  const target = (other: DocPage) => ({
    label: pageText(other, locale).label,
    href: docPath(other, locale),
  });
  return (
    <SiteShell navigation={docsNavigation(page, locale)} section="docs">
      <HStack gap={10} xstyle={styles.layout}>
        <VStack gap={6} xstyle={styles.article}>
          <HStack gap={3} align="center" wrap="wrap" xstyle={styles.bar}>
            <Breadcrumbs variant="supporting" label={t("doc.breadcrumb")}>
              <BreadcrumbItem href={withLocale("/docs", locale)}>{t("nav.docs")}</BreadcrumbItem>
              {group === undefined ? null : (
                <BreadcrumbItem>{groupTitle(group.title, locale)}</BreadcrumbItem>
              )}
              <BreadcrumbItem isCurrent>{pageText(page, locale).label}</BreadcrumbItem>
            </Breadcrumbs>
            <PageActions page={page} markdown={sourceOf(page, locale)} />
          </HStack>
          <Collapsible
            trigger={
              <HStack align="center" xstyle={styles.foldedLabel}>
                <Text weight="semibold">{t("doc.onThisPage")}</Text>
              </HStack>
            }
            defaultIsOpen={false}
            xstyle={styles.folded}
          >
            <VStack xstyle={styles.foldedList}>
              <Outline
                items={items.filter((item) => item.level > 1)}
                label={t("doc.onThisPage")}
                density="compact"
              />
            </VStack>
          </Collapsible>
          <PageHeadings value={headings}>
            <PageLinks value={resolveLinks}>
              <DocMarkdown source={markdown} />
            </PageLinks>
          </PageHeadings>
          <HStack xstyle={styles.flush} gap={2} wrap="wrap">
            <Button
              label={t("doc.edit")}
              variant="ghost"
              size="sm"
              icon={<GithubMark />}
              href={editUrl(page, locale)}
              target="_blank"
              rel="noopener noreferrer"
            />
            <Button
              label={t("doc.feedback")}
              variant="ghost"
              size="sm"
              icon={<MessageSquareWarning size={16} aria-hidden />}
              href={feedbackUrl(page, pageText(page, locale).label, locale)}
              target="_blank"
              rel="noopener noreferrer"
            />
          </HStack>
          {updated === undefined ? null : (
            <Text type="supporting" color="secondary">
              {t("doc.lastUpdated", { date: formatDate(updated, locale) })}
            </Text>
          )}
          <Pager
            previous={previous === undefined ? undefined : target(previous)}
            next={next === undefined ? undefined : target(next)}
          />
        </VStack>
        <VStack gap={3} xstyle={styles.rail}>
          <Text type="label" color="secondary">
            {t("doc.onThisPage")}
          </Text>
          {/* A heading lands 80px below the top of the window, clear of the bar; the list lights the
              one at that line, so the section a link goes to is the one it marks. */}
          <TocRail items={items} offset={80} label={t("doc.onThisPage")} />
        </VStack>
      </HStack>
    </SiteShell>
  );
};
