// The search of a site: the index of its pages and headings, the ranking, and the function the
// chrome's palette calls. The index holds the text of every page, so a host loads this entry with a
// dynamic `import()` when a reader first reaches for the search, not with the page.

export { buildIndex, createDocsFinder, searchIndex, sectionTexts } from "./search";
export type { SearchEntry } from "./search";
