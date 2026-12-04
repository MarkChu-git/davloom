import { DOC_GROUPS, docPath, groupOf, headingsOf, type DocPage } from "./nav";

/** One result of the search: a page, or a heading inside one. */
export interface SearchEntry {
  /** Where the result goes. */
  readonly id: string;
  readonly label: string;
  /** The page's label for a heading, and the page's description for a page. */
  readonly detail: string;
  readonly group: string;
  readonly kind: "page" | "heading";
}

/** The index of the search: each page, and each heading below a page's own title. */
export const buildIndex = (sources: readonly (readonly [DocPage, string])[]): SearchEntry[] =>
  sources.flatMap(([page, markdown]) => {
    const group = groupOf(page)?.title ?? DOC_GROUPS[0]?.title ?? "";
    const headings = headingsOf(markdown).filter((heading) => heading.level > 1);
    return [
      {
        id: docPath(page),
        label: page.label,
        detail: page.description,
        group,
        kind: "page" as const,
      },
      ...headings.map((heading) => ({
        id: `${docPath(page)}#${heading.id}`,
        label: heading.text,
        detail: page.label,
        group,
        kind: "heading" as const,
      })),
    ];
  });

const MAX_RESULTS = 30;

/**
 * The entries whose label, or whose detail for a page, holds every word of the query, pages before
 * headings and a label that starts with the query before the others. The query "" lists the pages.
 */
export const searchIndex = (index: readonly SearchEntry[], query: string): SearchEntry[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return index.filter((entry) => entry.kind === "page");
  const phrase = words.join(" ");
  const scored = index.flatMap((entry) => {
    const label = entry.label.toLowerCase();
    const text = entry.kind === "page" ? `${label} ${entry.detail.toLowerCase()}` : label;
    if (!words.every((word) => text.includes(word))) return [];
    const score =
      (entry.kind === "page" ? 0 : 2) +
      (label.startsWith(phrase) ? 0 : 1) +
      (label.includes(phrase) ? 0 : 1);
    return [{ entry, score }];
  });
  return scored
    .toSorted((a, b) => a.score - b.score)
    .slice(0, MAX_RESULTS)
    .map(({ entry }) => entry);
};
