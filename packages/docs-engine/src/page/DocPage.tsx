import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Button } from "@astryxdesign/core/Button";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Outline, parseOutlineFromMarkdown } from "@astryxdesign/core/Outline";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useMemo, type ReactNode } from "react";
import { useEngineT } from "../i18n/context";
import { DocMarkdown } from "../markdown/DocMarkdown";
import { headingsOf, type DocHeading } from "../markdown/headings";
import { PageHeadings, PageLinks } from "../markdown/pageContext";
import { headingTextEnd } from "../markdown/prepare";
import { Pager, type PagerTarget } from "./Pager";
import type { TocItem } from "./TocRail";

// On a screen only: a printed page is narrow too, but it has no list of sections above its text.
const OUTLINE_BREAKPOINT = "@media screen and (max-width: 1180px)";
// On paper the page keeps its text: the lists of sections, the links under it and the cards to the
// pages before and after it are for a reader with a window, and are left out.
const PRINT = "@media print";

/** A day, written in the reader's language; in UTC, so the prerendered text and the browser's agree. */
const formatDate = (iso: string, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso));

const styles = stylex.create({
  layout: {
    width: "100%",
    maxWidth: "76rem",
    marginInline: "auto",
    paddingInline: { default: spacingVars["--spacing-6"], [PRINT]: 0 },
    paddingBlock: { default: spacingVars["--spacing-8"], [PRINT]: 0 },
    boxSizing: "border-box",
    alignItems: "flex-start",
  },
  // A ghost button has 12px of space before its icon: the button is pulled out by that, so the icon
  // starts at the edge of the text above it, not 12px in.
  flush: {
    marginInlineStart: `calc(${spacingVars["--spacing-3"]} * -1)`,
    // A style given here replaces the stack's own `flex`, so it is said again.
    display: { default: "flex", [PRINT]: "none" },
  },
  article: { flex: 1, minWidth: 0, maxWidth: "46rem" },
  // Beside the rail the text leaves the rail's room from the start. The browser paints a long page
  // before it has read the rail, which follows the text; a text as wide as the row would then
  // narrow when the rail arrives, and every line under it would move.
  articleBesideRail: {
    maxWidth: {
      default: `min(46rem, 100% - 14rem - ${spacingVars["--spacing-10"]})`,
      [OUTLINE_BREAKPOINT]: "46rem",
      [PRINT]: "46rem",
    },
  },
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
  // A page that fills its room (`full`) has no rail beside it: its list of sections folds above it.
  articleFull: { maxWidth: "none" },
  layoutWidth: (width: string) => ({ maxWidth: width }),
  foldedAlways: { display: { default: "block", [PRINT]: "none" } },
  rail: {
    position: "sticky",
    // Clear of the bar at the top of the window, as a heading lands (see the list below).
    top: "5rem",
    width: "14rem",
    flexShrink: 0,
    display: { default: "block", [OUTLINE_BREAKPOINT]: "none", [PRINT]: "none" },
  },
});

/** One step of the trail that says where the page is. The last step is the page itself. */
export interface DocPageCrumb {
  readonly label: string;
  /** Where the step goes. A step with none, such as a group of pages, is only a name. */
  readonly href?: string;
}

/** A link under the text of the page, such as one to edit it. */
export interface DocPageLink {
  readonly label: string;
  readonly href: string;
  /** Opens in a new tab; the link has an icon, hidden from assistive technology, before its label. */
  readonly icon: ReactNode;
}

/** What draws the table of contents beside the page. */
export interface DocPageRail {
  /** Every heading of the page, the page's title first. */
  readonly items: readonly TocItem[];
  /** How far below the top of the window a heading lands. */
  readonly offset: number;
  /** The name of the list. */
  readonly label: string;
}

/**
 * The headings of a page with the text a reader sees in each: its inline Markdown (`**bold**`,
 * `\#`, `&amp;`, links and code) read by the renderer's own parser, as the outline showed it before
 * the anchors came from `headingsOf`. The anchors and the marks stay those of `headingsOf`.
 */
export const shownHeadings = (markdown: string): DocHeading[] => {
  const lines = markdown.split("\n");
  return headingsOf(markdown).map((heading) => {
    const line = lines[heading.line] ?? "";
    const label = parseOutlineFromMarkdown(line.slice(0, headingTextEnd(line)).trimStart())[0]
      ?.label;
    return label === undefined || label === "" ? heading : { ...heading, text: label };
  });
};

/** The headings of a page as the table of contents lists them: all but those marked `[!toc]`. */
export const tocItems = (headings: readonly DocHeading[]): TocItem[] =>
  headings.flatMap((heading) =>
    heading.toc === "hidden" ? [] : [{ id: heading.id, label: heading.text, level: heading.level }],
  );

/** The table of contents beside the page (Fumadocs' `tableOfContent`). */
export interface DocPageToc {
  /** Shows it. Default `true`. */
  readonly enabled?: boolean;
  /** Shown above the list, under its name. */
  readonly header?: ReactNode;
  /** Shown below the list, such as a link to edit the page. */
  readonly footer?: ReactNode;
}

/** The list of sections that folds above the text where the rail has no room (Fumadocs' `tableOfContentPopover`). */
export interface DocPageTocPopover {
  /** Shows it. Default `true`. */
  readonly enabled?: boolean;
}

/** The distance below the top of the window at which a heading lands, clear of the top bar. */
const LANDING_OFFSET = 80;

/** The table of contents beside the page, as a plain list of links to its headings. */
const PlainRail = ({ items, label }: DocPageRail) => (
  <Outline items={items.filter((item) => item.level > 1)} label={label} density="compact" />
);

const plainRail = (rail: DocPageRail) => <PlainRail {...rail} />;

/**
 * One page of documentation: its Markdown, the table of contents beside it, and the way on. The
 * host's frame (`DocsShell`) goes around it, and everything that comes from the host's content (the
 * Markdown with its links resolved, the trail, the buttons, the neighbours) comes in as props.
 */
export const DocPage = ({
  markdown,
  body,
  resolveLinks,
  crumbs,
  trailLabel,
  actions,
  links = [],
  updated,
  previous,
  next,
  renderRail = plainRail,
  related,
  tableOfContent = {},
  tableOfContentPopover = {},
  full = false,
  layoutWidth,
  notice,
}: {
  /** The page's Markdown, with the links in it already resolved to the host's addresses. */
  markdown: string;
  /**
   * What the page shows in place of rendering `markdown`: an MDX page's content
   * (`@davloom/docs-engine/mdx/pages`). `markdown` still gives the table of contents and the anchors,
   * so it is the page's Markdown as `markdownOfMdx` writes it.
   */
  body?: ReactNode;
  /** Resolves the links of Markdown inside an example's fence, which the pass over `markdown` leaves alone. */
  resolveLinks: (text: string) => string;
  /** Where the page is, from the top of the site to the page itself. */
  crumbs: readonly DocPageCrumb[];
  /** The name of the trail for assistive technology: "You are here". */
  trailLabel: string;
  /** What a reader can do with the page, beside the trail (`PageActions`). */
  actions?: ReactNode;
  /** Links under the text, such as editing the page or reporting a problem with it. */
  links?: readonly DocPageLink[];
  /** The day the page last changed, as an ISO 8601 date. The line is left out without it. */
  updated?: string;
  previous?: PagerTarget;
  next?: PagerTarget;
  /** Draws the table of contents beside the page. Without it, a plain list of links. */
  renderRail?: (rail: DocPageRail) => ReactNode;
  /** What follows the text, before the links under it: the pages it links to (`DocsPageLinks`). */
  related?: ReactNode;
  /** The table of contents beside the page. */
  tableOfContent?: DocPageToc;
  /** The list of sections above the text on a window too narrow for the rail. */
  tableOfContentPopover?: DocPageTocPopover;
  /**
   * The page fills the room beside the sidebar (Fumadocs' `full`): no rail beside it, and its
   * list of sections folds above the text at every width.
   */
  full?: boolean;
  /** How wide the page and its rail may grow, a CSS length. Default `76rem`. */
  layoutWidth?: string;
  /** Shown above the text, such as a note that the page is not translated yet. */
  notice?: ReactNode;
}) => {
  const t = useEngineT();
  const { locale } = t;
  const headings = useMemo(() => shownHeadings(markdown), [markdown]);
  // The table of contents: every heading but those marked `[!toc]`, with the anchors the page has.
  const items = useMemo(() => tocItems(headings), [headings]);
  const last = crumbs.length - 1;
  const sections = items.filter((item) => item.level > 1);
  const hasRail = tableOfContent.enabled !== false && !full;
  // A page with no sections has nothing to fold above its text.
  const hasPopover = tableOfContentPopover.enabled !== false && sections.length > 0;
  return (
    <HStack
      gap={10}
      xstyle={[styles.layout, layoutWidth === undefined ? null : styles.layoutWidth(layoutWidth)]}
    >
      <VStack
        gap={6}
        xstyle={[styles.article, hasRail && styles.articleBesideRail, full && styles.articleFull]}
      >
        <HStack gap={3} align="center" wrap="wrap" xstyle={styles.bar}>
          {crumbs.length === 0 ? (
            <span />
          ) : (
            <Breadcrumbs variant="supporting" label={trailLabel}>
              {crumbs.map((crumb, index) => (
                <BreadcrumbItem
                  key={crumb.href ?? crumb.label}
                  href={crumb.href}
                  isCurrent={index === last}
                >
                  {crumb.label}
                </BreadcrumbItem>
              ))}
            </Breadcrumbs>
          )}
          {actions}
        </HStack>
        {notice}
        {hasPopover ? (
          <Collapsible
            trigger={
              <HStack align="center" xstyle={styles.foldedLabel}>
                <Text weight="semibold">{t("doc.onThisPage")}</Text>
              </HStack>
            }
            defaultIsOpen={false}
            xstyle={[styles.folded, full && styles.foldedAlways]}
          >
            <VStack xstyle={styles.foldedList}>
              <Outline items={sections} label={t("doc.onThisPage")} density="compact" />
            </VStack>
          </Collapsible>
        ) : null}
        <PageHeadings value={headings}>
          <PageLinks value={resolveLinks}>{body ?? <DocMarkdown source={markdown} />}</PageLinks>
        </PageHeadings>
        {related}
        <HStack xstyle={styles.flush} gap={2} wrap="wrap">
          {links.map((link) => (
            <Button
              key={link.href}
              label={link.label}
              variant="ghost"
              size="sm"
              icon={link.icon}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
            />
          ))}
        </HStack>
        {updated === undefined ? null : (
          <Text type="supporting" color="secondary">
            {t("doc.lastUpdated", { date: formatDate(updated, locale) })}
          </Text>
        )}
        <Pager previous={previous} next={next} />
      </VStack>
      {hasRail ? (
        <VStack gap={3} xstyle={styles.rail}>
          <Text type="label" color="secondary">
            {t("doc.onThisPage")}
          </Text>
          {tableOfContent.header}
          {/* A heading lands 80px below the top of the window, clear of the bar; the list lights the
            one at that line, so the section a link goes to is the one it marks. */}
          {sections.length === 0 ? (
            <Text type="supporting" color="secondary">
              {t("doc.noSections")}
            </Text>
          ) : (
            renderRail({ items, offset: LANDING_OFFSET, label: t("doc.onThisPage") })
          )}
          {tableOfContent.footer}
        </VStack>
      ) : null}
    </HStack>
  );
};
