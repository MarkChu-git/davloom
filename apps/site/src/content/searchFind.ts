import { createDocsFinder } from "@davloom/docs-engine/search";
import { OPERATIONS } from "../api/spec";
import { allSources } from "./docs";
import { nav } from "./nav";
import { buildIndex, operationEntries } from "./search";

/**
 * The site's search, which the engine's palette calls: this module holds the text of every page for
 * its index, so it loads (it is imported dynamically) when a reader first reaches for the search,
 * not with the page. A language the site does not have is searched in English. Every page, heading
 * and operation of the site in a language is built once for each, when first asked.
 */
export const find = createDocsFinder(nav, (locale) => [
  ...buildIndex(allSources(locale), locale),
  ...operationEntries(OPERATIONS, locale),
]);
