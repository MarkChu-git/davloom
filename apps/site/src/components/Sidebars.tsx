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
 * The choice of light, dark or the device's own color mode below the sidebar, loaded apart, so its
 * buttons and tooltips are not part of the code every page needs first. Its code starts loading
 * with this module, which only a page with a sidebar loads, so it has come by the time the shell
 * hydrates the footer after the frame (`Later` in `DocsShell`), which then does not wait for it,
 * nor the page's `data-hydrated` with it.
 */
const SidebarColorMode = lazyOptional(() =>
  import("./SidebarColorMode").then((module) => module.SidebarColorMode),
);
SidebarColorMode.preload();

/**
 * One element for every page, so a move to another page hands the shell's footer the same element
 * and does not draw it again.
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
