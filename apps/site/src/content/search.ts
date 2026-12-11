import { buildIndex as buildEngineIndex, type SearchEntry } from "@davloom/docs-engine/search";
import { referencePath, type Field, type Operation } from "../api/spec";
import type { Locale } from "../i18n/locale";
import { operationText } from "../i18n/messages/content";
import { translator } from "../i18n/translate";
import { nav, type DocPage } from "./nav";

export { searchIndex, sectionTexts, type SearchEntry } from "@davloom/docs-engine/search";

/** The names of fields and of the fields inside them, each once, in the order the reference lists them. */
const fieldNames = (fields: readonly Field[]): string[] =>
  fields.flatMap((field) => [field.name, ...fieldNames(field.children)]);

/**
 * The words a reader may look for an operation by that are not in its name: the names of its
 * parameters, of the fields of its body and of the fields of its successful answers.
 */
export const operationFieldText = (operation: Operation): string =>
  [
    ...new Set(
      fieldNames([
        ...operation.pathParameters,
        ...operation.queryParameters,
        ...(operation.body?.fields ?? []),
        // A refusal has the same fields on every operation, so only a success's say what it gives.
        ...operation.responses
          .filter((response) => response.status.startsWith("2"))
          .flatMap((response) => response.fields),
      ]),
    ),
  ].join(" ");

/**
 * The entries of the API's operations: found by name, method, path or summary, and by the names of
 * their parameters and fields, which rank after a name.
 */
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
      text: operationFieldText(operation),
    };
  });

/** The index of the search: each page, and each heading below a page's own title. */
export const buildIndex = (
  sources: readonly (readonly [DocPage, string])[],
  locale: Locale = "en",
): SearchEntry[] => buildEngineIndex(nav, sources, locale);
