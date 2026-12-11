import { docsSidebarEntries, lazyOptional, type DocsNavigation } from "@davloom/docs-engine/chrome";
import { PenLine } from "lucide-react";
import { OPERATION_GROUPS, referencePath, type Operation } from "../api/spec";
import { GRAPH_PATH, nav, type DocPage } from "../content/nav";
import { translator } from "../i18n/translate";
import type { Locale } from "../i18n/locale";
import { withLocale } from "../i18n/locale";
import { operationGroupTitle, operationText } from "../i18n/messages/content";
import { GithubGlyph } from "./GithubMark";
import { MethodToken } from "./MethodToken";

/**
 * The color mode choice below the sidebar, loaded apart: the prerendered page has it, and the
 * shell hydrates the sidebar's footer after the rest of the page (`Later` in `DocsShell`), so its
 * code loads then, not with the code every page needs first.
 */
const loadColorMode = () => import("./SidebarColorMode").then((module) => module.SidebarColorMode);

// In the browser the chunk is asked for as this module runs, beside the page's own code and not
// before it, so it has usually come by the time the footer hydrates.
const colorModeCode = typeof document === "undefined" ? undefined : loadColorMode();
colorModeCode?.catch(() => undefined);

const SidebarColorMode = lazyOptional(() => colorModeCode ?? loadColorMode());

/**
 * One footer element for every page: the shell then hands the footer's boundary the same element
 * on a move to another page, so the move neither waits for the chunk nor draws the footer again.
 */
const COLOR_MODE_FOOTER = <SidebarColorMode />;

/** The icons site.ts names in the sidebar. */
const SIDEBAR_ICONS = { pen: PenLine, github: GithubGlyph };

/**
 * The sidebar of the documentation: every page, in groups and folders, the current one selected,
 * then the map of the links between them, selected when `current` is `"graph"`. Below them, the
 * choice of light, dark or the device's own color mode.
 */
export const docsNavigation = (
  current: DocPage | "graph" | undefined,
  locale: Locale,
): DocsNavigation => ({
  label: translator(locale)("nav.documentation"),
  entries: [
    ...docsSidebarEntries(nav, {
      current: current === "graph" ? undefined : current,
      locale,
      icons: SIDEBAR_ICONS,
    }),
    {
      label: translator(locale)("graph.title"),
      href: withLocale(GRAPH_PATH, locale),
      isCurrent: current === "graph",
    },
  ],
  footer: COLOR_MODE_FOOTER,
});

/** The sidebar of the API reference: the overview, then every operation under its group. */
export const referenceNavigation = (
  current: Operation | undefined,
  locale: Locale,
): DocsNavigation => {
  const t = translator(locale);
  return {
    label: t("nav.apiReference"),
    entries: [
      {
        label: t("nav.overview"),
        href: withLocale("/reference", locale),
        isCurrent: current === undefined,
      },
      ...OPERATION_GROUPS.map((group) => ({
        title: operationGroupTitle(group.title, locale),
        items: group.operations.map((operation) => ({
          label: operationText(operation, locale).title,
          href: referencePath(operation, locale),
          isCurrent: operation.id === current?.id,
          endContent: <MethodToken method={operation.method} />,
        })),
      })),
    ],
  };
};
