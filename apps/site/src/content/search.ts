import { buildIndex as buildEngineIndex, type SearchEntry } from "@davloom/docs-engine/search";
import { referencePath, type Operation } from "../api/spec";
import type { Locale } from "../i18n/locale";
import { operationText } from "../i18n/messages/content";
import { translator } from "../i18n/translate";
import { nav, type DocPage } from "./nav";

export { searchIndex, sectionTexts, type SearchEntry } from "@davloom/docs-engine/search";

/** The entries of the API's operations: found by name, method, path or summary. */
export const operationEntries = (
  operations: readonly Operation[],
  locale: Locale = "en",
): SearchEntry[] =>
  operations.map((operation) => {
    const text = operationText(operation, locale);
    return {
      id: referencePath(operation, locale),
      label: text.title,
      detail: `${operation.method} ${operation.path}: ${text.summary}`,
      group: translator(locale)("nav.apiReference"),
      kind: "extra" as const,
    };
  });

/** The index of the search: each page, and each heading below a page's own title. */
export const buildIndex = (
  sources: readonly (readonly [DocPage, string])[],
  locale: Locale = "en",
): SearchEntry[] => buildEngineIndex(nav, sources, locale);
