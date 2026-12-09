import type { DocsFind, DocsSearchResult } from "@davloom/docs-engine/chrome";
import { OPERATIONS } from "../api/spec";
import { LOCALES, type Locale } from "../i18n/locale";
import { allSources } from "./docs";
import { buildIndex, operationEntries, searchIndex, type SearchEntry } from "./search";

const toResult = (entry: SearchEntry): DocsSearchResult => ({
  href: entry.id,
  label: entry.label,
  detail: entry.detail,
  group: entry.group,
});

const indexes = new Map<Locale, readonly SearchEntry[]>();

/** Every page, heading and operation of the site in a language. Built once for each, when first asked. */
const indexOf = (locale: Locale): readonly SearchEntry[] => {
  const known = indexes.get(locale);
  if (known !== undefined) return known;
  const index = [
    ...buildIndex(allSources(locale), locale),
    ...operationEntries(OPERATIONS, locale),
  ];
  indexes.set(locale, index);
  return index;
};

/**
 * The site's search, which the engine's palette calls: this module holds the text of every page for
 * its index, so it loads (it is imported dynamically) when a reader first reaches for the search,
 * not with the page. A language the site does not have is searched in English.
 */
export const find: DocsFind = (query, locale) => {
  const language = LOCALES.find((candidate) => candidate === locale) ?? "en";
  return searchIndex(indexOf(language), query).map(toResult);
};
