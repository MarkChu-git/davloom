import { headingsOf } from "@davloom/docs-engine/headings";
import { referencePath, type Operation } from "../api/spec";
import type { Locale } from "../i18n/locale";
import { groupTitle, operationText, pageText } from "../i18n/messages/content";
import { translator } from "../i18n/translate";
import { DOC_GROUPS, docPath, groupOf, type DocPage } from "./nav";

/** One result of the search: a page, a heading inside one, or an operation of the API. */
export interface SearchEntry {
  /** Where the result goes. */
  readonly id: string;
  readonly label: string;
  /** The page's label for a heading, and the page's description for a page. */
  readonly detail: string;
  readonly group: string;
  readonly kind: "page" | "heading" | "operation";
  /** What the section says, as plain text: a page's own text before its first heading, or a heading's. */
  readonly text?: string;
}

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
      kind: "operation" as const,
    };
  });

/** Markdown as the words a reader would type: no marks of links, code, emphasis, tables or containers. */
const plain = (line: string): string =>
  line
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/, "")
    .replace(/^:{3,}.*$/, "")
    .replace(/^\[!\w+\]\s*/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*_|~]/g, " ");

/**
 * The text of a page by section, in the order of the headings `headingsOf` finds: what comes before
 * the first heading, then what is under each heading, with the level of that heading. Code blocks
 * count as text, as a reader searches for a command as often as for a word.
 */
export const sectionTexts = (markdown: string): { level: number; text: string }[] => {
  const sections: { level: number; lines: string[] }[] = [{ level: 0, lines: [] }];
  let fence: string | undefined;
  for (const line of markdown.split("\n")) {
    const opening = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (opening !== undefined) {
      if (fence === undefined) fence = opening;
      else if (opening.startsWith(fence)) fence = undefined;
      continue;
    }
    const heading = fence === undefined ? /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line) : null;
    if (heading !== null) sections.push({ level: heading[1]?.length ?? 1, lines: [] });
    else sections.at(-1)?.lines.push(fence === undefined ? plain(line) : line);
  }
  return sections.map(({ level, lines }) => ({
    level,
    text: lines.join(" ").replace(/\s+/g, " ").trim(),
  }));
};

/** The index of the search: each page, and each heading below a page's own title. */
export const buildIndex = (
  sources: readonly (readonly [DocPage, string])[],
  locale: Locale = "en",
): SearchEntry[] =>
  sources.flatMap(([page, markdown]) => {
    const sections = sectionTexts(markdown);
    // The page's own text is what is outside the headings below its title.
    const pageBody = sections
      .filter((section) => section.level <= 1)
      .map((section) => section.text)
      .join(" ");
    const headingBodies = sections.filter((section) => section.level > 1);
    const text = pageText(page, locale);
    const group = groupTitle(groupOf(page)?.title ?? DOC_GROUPS[0]?.title ?? "", locale);
    const headings = headingsOf(markdown).filter((heading) => heading.level > 1);
    return [
      {
        id: docPath(page, locale),
        label: text.label,
        detail: text.description,
        group,
        kind: "page" as const,
        text: pageBody,
      },
      ...headings.map((heading, index) => ({
        id: `${docPath(page, locale)}#${heading.id}`,
        label: heading.text,
        detail: text.label,
        group,
        kind: "heading" as const,
        text: headingBodies[index]?.text,
      })),
    ];
  });

const MAX_RESULTS = 30;
const SNIPPET_RADIUS = 48;

/** The entry with the words around the first word the text holds, in place of its detail. */
const withSnippet = (entry: SearchEntry, words: readonly string[]): SearchEntry => {
  const text = entry.text ?? "";
  const lower = text.toLowerCase();
  const at = Math.min(...words.map((word) => lower.indexOf(word)).filter((found) => found !== -1));
  const from = Math.max(0, at - SNIPPET_RADIUS);
  const to = Math.min(text.length, at + SNIPPET_RADIUS);
  const snippet = `${from > 0 ? "…" : ""}${text.slice(from, to).trim()}${to < text.length ? "…" : ""}`;
  // A heading keeps the name of its page in front, so the result still says where it is.
  return { ...entry, detail: entry.kind === "heading" ? `${entry.detail}: ${snippet}` : snippet };
};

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
    const named = entry.kind === "heading" ? label : `${label} ${entry.detail.toLowerCase()}`;
    const body = entry.text?.toLowerCase() ?? "";
    // A word may be in the name or in the text, and a result that needs the text ranks last.
    if (!words.every((word) => named.includes(word) || body.includes(word))) return [];
    const isNamed = words.every((word) => named.includes(word));
    const score =
      (entry.kind === "page" ? 0 : entry.kind === "operation" ? 1 : 2) +
      (label.startsWith(phrase) ? 0 : 1) +
      (label.includes(phrase) ? 0 : 1) +
      (isNamed ? 0 : 4);
    return [{ entry: isNamed ? entry : withSnippet(entry, words), score }];
  });
  return scored
    .toSorted((a, b) => a.score - b.score)
    .slice(0, MAX_RESULTS)
    .map(({ entry }) => entry);
};
