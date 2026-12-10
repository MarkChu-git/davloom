import type { DocsNavigation } from "@davloom/docs-engine/chrome";
import { OPERATION_GROUPS, referencePath, type Operation } from "../api/spec";
import {
  DOC_GROUPS,
  GRAPH_PATH,
  docPath,
  groupTitle,
  pageText,
  type DocPage,
} from "../content/nav";
import { translator } from "../i18n/translate";
import type { Locale } from "../i18n/locale";
import { withLocale } from "../i18n/locale";
import { operationGroupTitle, operationText } from "../i18n/messages/content";
import { MethodToken } from "./MethodToken";

/**
 * The sidebar of the documentation: every page, in groups, the current one selected, then the map
 * of the links between them, selected when `current` is `"graph"`.
 */
export const docsNavigation = (
  current: DocPage | "graph" | undefined,
  locale: Locale,
): DocsNavigation => ({
  label: translator(locale)("nav.documentation"),
  entries: [
    ...DOC_GROUPS.map((group) => ({
      title: groupTitle(group.title, locale),
      items: group.pages.map((page) => ({
        label: pageText(page, locale).label,
        href: docPath(page, locale),
        isCurrent: current !== "graph" && page.file === current?.file,
      })),
    })),
    {
      label: translator(locale)("graph.title"),
      href: withLocale(GRAPH_PATH, locale),
      isCurrent: current === "graph",
    },
  ],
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
