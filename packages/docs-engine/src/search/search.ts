import type { DocsFind, DocsSearchResult } from "../chrome/host";
import { atxHeading, fenceAfter, headingsOf } from "../markdown/headings";
import type { SitePage } from "../site/config";
import type { SiteNav } from "../site/nav";
import { Closeness, holds, meet, queryTerms, wordsOf, type Meeting } from "./match";

/** One result of the search: a page, a heading inside one, or an entry the host adds (an API operation). */
export interface SearchEntry {
  /** Where the result goes. */
  readonly id: string;
  readonly label: string;
  /** The page's label for a heading, and the page's description for a page. */
  readonly detail: string;
  readonly group: string;
  /**
   * `page` and `heading` are the engine's, from the Markdown. `extra` is any other thing the host
   * lists, such as the operations of an API reference: it ranks after a page and before a heading.
   */
  readonly kind: "page" | "heading" | "extra";
  /** What the section says, as plain text: a page's own text before its first heading, or a heading's. */
  readonly text?: string;
  /**
   * The words of the label, detail and text that the query met, in lower case, for the results to
   * mark: set by `searchIndex` on what it finds, never on an entry of the index.
   */
  readonly marks?: readonly string[];
}

const LINE_BREAK = /[\n\r\u2028\u2029]/;

/**
 * `[text](destination)` and `![alt](source)` turned into `text` and `alt`, read once from left to
 * right: a `[` with no `]` after it, or a `]` that no `(` follows, is looked for again by each
 * `[` after it, so each place the scan looks for is found once and kept while later openings reach it.
 */
const withoutLinkMarks = (line: string): string => {
  let out = "";
  let at = 0;
  let from = 0;
  let close = -1;
  let paren = -1;
  for (;;) {
    const open = line.indexOf("[", from);
    if (open === -1) break;
    from = open + 1;
    if (close < open) close = line.indexOf("]", open + 1);
    if (close === -1) break;
    if (line[close + 1] !== "(") continue;
    if (paren < close) paren = line.indexOf(")", close + 2);
    if (paren === -1) break;
    // An image's `!` belongs to the mark that is removed, unless an earlier mark has taken it.
    const start = open > at && line[open - 1] === "!" ? open - 1 : open;
    out += line.slice(at, start) + line.slice(open + 1, close);
    at = from = paren + 1;
  }
  return out + line.slice(at);
};

/**
 * The start of the line that a Markdown mark takes: up to three spaces, then `#` to `######` and a
 * space, `>` and perhaps a space, a bullet and a space, or a number with a dot and a space.
 */
const LINE_MARK = /^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/;

/** The tags of components in text outside code turned into the text of their quoted values. */
const tagsToValues = (line: string): string => {
  let out = "";
  let at = 0;
  for (
    let open = line.indexOf("<");
    open !== -1;
    open = line.indexOf("<", Math.max(open + 1, at))
  ) {
    const first = line[open + 1] === "/" ? line[open + 2] : line[open + 1];
    if (first === undefined || first < "A" || first > "Z") continue;
    const close = line.indexOf(">", open);
    if (close === -1) break;
    const values = line
      .slice(open, close)
      .split('"')
      .filter((_, index) => index % 2 === 1);
    out += `${line.slice(at, open)} ${values.join(" ")} `;
    at = close + 1;
  }
  return out + line.slice(at);
};

/**
 * The inline code spans of a line, as [start, end) pairs: a run of backticks up to the next run of
 * the same length. A run with no such partner is plain text. Each run is read once, so the time is
 * in line with the length of the line.
 */
const codeSpans = (line: string): [number, number][] => {
  const runs: [number, number][] = [];
  for (let at = line.indexOf("`"); at !== -1; at = line.indexOf("`", at)) {
    let end = at;
    while (line[end] === "`") end++;
    runs.push([at, end]);
    at = end;
  }
  // For each run, the index of the next run of the same length, found from the right.
  const next: (number | undefined)[] = [];
  const latest = new Map<number, number>();
  for (let index = runs.length - 1; index >= 0; index--) {
    const [start, end] = runs[index] ?? [0, 0];
    next[index] = latest.get(end - start);
    latest.set(end - start, index);
  }
  const spans: [number, number][] = [];
  for (let index = 0; index < runs.length; index++) {
    const partner = next[index];
    if (partner === undefined) continue;
    spans.push([runs[index]?.[0] ?? 0, runs[partner]?.[1] ?? 0]);
    index = partner;
  }
  return spans;
};

/**
 * The tags of components in a line of an MDX page (`<Tabs>`, `</Tab>`, `<Card title="Setup" />`:
 * a name that starts with a capital letter) turned into the text of their quoted values, the titles a
 * reader sees. Inline code stays as written, so `Promise<Response>` keeps both its words. Read once
 * from left to right; HTML's lower-case tags are left as they are.
 */
export const withoutComponentTags = (line: string): string => {
  let out = "";
  let at = 0;
  for (const [start, end] of codeSpans(line)) {
    out += tagsToValues(line.slice(at, start)) + line.slice(start, end);
    at = end;
  }
  return out + tagsToValues(line.slice(at));
};

/** Markdown as the words a reader would type: no marks of links, code, emphasis, tables or containers. */
const plain = (line: string): string => {
  // A backslash escape is the character it escapes, and never a mark: `\[l\](u)` is no link and
  // `\<Tabs\>` no tag. Each is held as a private-use character until the marks are gone.
  const held = line.replace(/\\([!-/:-@[-`{-~])/g, (_, ch: string) =>
    String.fromCharCode(HELD + ch.charCodeAt(0)),
  );
  const unmarked = withoutComponentTags(held).replace(LINE_MARK, "");
  // A container's opening or closing line: three or more colons and the rest of a line of its own.
  const unfenced = unmarked.startsWith(":::") && !LINE_BREAK.test(unmarked) ? "" : unmarked;
  return withoutLinkMarks(unfenced.replace(/^\[!\w+\]\s*/, ""))
    .replace(/[`*_|~]/g, " ")
    .replace(/[-]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - HELD));
};

/** Where the private-use characters that hold escaped ASCII punctuation start. */
const HELD = 0xe000;

/**
 * The text of a page by section, in the order of the headings `headingsOf` finds: what comes before
 * the first heading, then what is under each heading, with the level of that heading. Code blocks
 * count as text, as a reader searches for a command as often as for a word.
 */
export const sectionTexts = (markdown: string): { level: number; text: string }[] => {
  const sections: { level: number; lines: string[] }[] = [{ level: 0, lines: [] }];
  let fence: string | undefined;
  for (const line of markdown.split("\n")) {
    // Fences open and close as `headingsOf` reads them, so the sections match its headings.
    const before = fence;
    fence = fenceAfter(line, fence);
    if ((before === undefined) !== (fence === undefined)) continue;
    const heading = fence === undefined ? atxHeading(line) : undefined;
    if (heading !== undefined) sections.push({ level: heading.level, lines: [] });
    else sections.at(-1)?.lines.push(fence === undefined ? plain(line) : line);
  }
  return sections.map(({ level, lines }) => ({
    level,
    text: lines.join(" ").replace(/\s+/g, " ").trim(),
  }));
};

/** The index of the search: each page, and each heading below a page's own title. */
export const buildIndex = <L extends string>(
  nav: SiteNav<L>,
  sources: readonly (readonly [SitePage, string])[],
  locale: L,
): SearchEntry[] =>
  sources.flatMap(([page, markdown]) => {
    const sections = sectionTexts(markdown);
    // The page's own text is what is outside the headings below its title.
    const pageBody = sections
      .filter((section) => section.level <= 1)
      .map((section) => section.text)
      .join(" ");
    const headingBodies = sections.filter((section) => section.level > 1);
    const text = nav.pageText(page, locale);
    const group = nav.groupTitle(nav.groupOf(page)?.title ?? nav.groups[0]?.title ?? "", locale);
    const headings = headingsOf(markdown).filter((heading) => heading.level > 1);
    return [
      {
        id: nav.docPath(page, locale),
        label: text.label,
        detail: text.description,
        group,
        kind: "page" as const,
        text: pageBody,
      },
      ...headings.map((heading, index) => ({
        id: `${nav.docPath(page, locale)}#${heading.id}`,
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
  const found = words.map((word) => lower.indexOf(word)).filter((at) => at !== -1);
  const at = found.length > 0 ? Math.min(...found) : 0;
  const from = Math.max(0, at - SNIPPET_RADIUS);
  const to = Math.min(text.length, at + SNIPPET_RADIUS);
  const snippet = `${from > 0 ? "…" : ""}${text.slice(from, to).trim()}${to < text.length ? "…" : ""}`;
  // A heading keeps the name of its page in front, so the result still says where it is.
  return { ...entry, detail: entry.kind === "heading" ? `${entry.detail}: ${snippet}` : snippet };
};

/** What the search reads of an entry, in lower case, with its words split once, when first needed. */
interface Readable {
  readonly name: string;
  readonly body: string;
  readonly nameWords: () => readonly string[];
  readonly labelWords: () => readonly string[];
  readonly bodyWords: () => readonly string[];
}

const once = (make: () => readonly string[]) => {
  let made: readonly string[] | undefined;
  return () => (made ??= make());
};

/** The readable form of each entry, kept while the entry lives, so a keystroke splits no text again. */
const readables = new WeakMap<SearchEntry, Readable>();
const readableOf = (entry: SearchEntry): Readable => {
  const known = readables.get(entry);
  if (known !== undefined) return known;
  const label = entry.label.toLowerCase();
  // A heading's detail is its page's name, which the heading does not say.
  const name = entry.kind === "heading" ? label : `${label} ${entry.detail.toLowerCase()}`;
  const body = entry.text?.toLowerCase() ?? "";
  const made = {
    name,
    body,
    nameWords: once(() => wordsOf(name)),
    labelWords: once(() => wordsOf(label)),
    bodyWords: once(() => wordsOf(body)),
  };
  readables.set(entry, made);
  return made;
};

/** The closer of two meetings, the one in the name when they are as close. */
const closer = (name: Meeting | undefined, body: Meeting | undefined) =>
  body === undefined || (name !== undefined && name.closeness >= body.closeness) ? name : body;

/**
 * A word of the query that fewer entries than this hold as typed may also be met by another form
 * or a typo: the fallback, as a search engine's tolerance is, never in place of the words as typed.
 */
const FEW_EXACT = 3;

const KIND_RANK = { page: 0, extra: 1, heading: 2 } as const;

/** The rank of a result in its tier, the lower the earlier: the ranking of the search as typed. */
const rankOf = (
  entry: SearchEntry,
  isNamed: boolean,
  label: { startsWith: boolean; includes: boolean },
) =>
  KIND_RANK[entry.kind] + (label.startsWith ? 0 : 1) + (label.includes ? 0 : 1) + (isNamed ? 0 : 4);

const ranked = (found: readonly { entry: SearchEntry; rank: number }[]) =>
  found.toSorted((a, b) => a.rank - b.rank).map(({ entry }) => entry);

/**
 * The entries that hold every word of the query in their label, their detail for a page, or their
 * text: pages before headings, a label that starts with the query before the others, and a result
 * that needs the text after one named by the query. The query "" lists the pages.
 *
 * Two tiers, the first always whole before the second: the entries that hold every word as typed
 * (a run of Chinese as one string), then, for a word that fewer than three entries hold as typed,
 * those that meet it by another form (`recordings` finds `recording`), by the words of a Chinese
 * run in any order, or with a typo (one from five letters, two from eight). Each result carries the
 * words it met, in `marks`.
 */
export const searchIndex = (index: readonly SearchEntry[], query: string): SearchEntry[] => {
  const terms = queryTerms(query);
  if (terms.length === 0) return index.filter((entry) => entry.kind === "page");
  const phrase = terms.map((term) => term.text).join(" ");
  const asTyped = terms.map((term) => term.text);
  const exact: { entry: SearchEntry; rank: number }[] = [];
  const others: SearchEntry[] = [];
  const hits = terms.map(() => 0);
  for (const entry of index) {
    const readable = readableOf(entry);
    let holdsAll = true;
    let isNamed = true;
    terms.forEach((term, at) => {
      const inName = holds(term, readable.name);
      if (inName || holds(term, readable.body)) hits[at] = (hits[at] ?? 0) + 1;
      else holdsAll = false;
      if (!inName) isNamed = false;
    });
    if (!holdsAll) {
      others.push(entry);
      continue;
    }
    const label = entry.label.toLowerCase();
    const rank = rankOf(entry, isNamed, {
      startsWith: label.startsWith(phrase),
      includes: label.includes(phrase),
    });
    const shown = isNamed ? entry : withSnippet(entry, asTyped);
    exact.push({ entry: { ...shown, marks: asTyped }, rank });
  }
  const fallback = terms.map((_, at) => (hits[at] ?? 0) < FEW_EXACT);
  if (!fallback.includes(true) || exact.length >= MAX_RESULTS) {
    return ranked(exact).slice(0, MAX_RESULTS);
  }
  const near = others.flatMap((entry) => {
    const readable = readableOf(entry);
    const marks: string[] = [];
    let isNamed = true;
    let hasTypo = false;
    for (const [at, term] of terms.entries()) {
      const may = fallback[at] ?? false;
      const inName = meet(term, readable.name, readable.nameWords, may);
      // A word met as typed in the name needs no look at the text.
      const inBody =
        inName?.closeness === Closeness.Exact
          ? undefined
          : meet(term, readable.body, readable.bodyWords, may);
      const best = closer(inName, inBody);
      if (best === undefined) return [];
      if (inName === undefined) isNamed = false;
      if (best.closeness === Closeness.Typo) hasTypo = true;
      marks.push(...(inName?.marks ?? []), ...(inBody?.marks ?? []));
    }
    const label = entry.label.toLowerCase();
    // The label counts as starting with the query, or holding it, when it starts with a word the
    // query met, or meets every word of the query on its own.
    const inLabel = terms.map((term, at) =>
      meet(term, label, readable.labelWords, fallback[at] ?? false),
    );
    const labelMeetsAll = inLabel.every((meeting) => meeting !== undefined);
    const rank = rankOf(entry, isNamed, {
      startsWith:
        label.startsWith(phrase) ||
        (labelMeetsAll && (inLabel[0]?.marks ?? []).some((mark) => label.startsWith(mark))),
      includes: label.includes(phrase) || labelMeetsAll,
    });
    const unique = [...new Set(marks)];
    const shown = isNamed ? entry : withSnippet(entry, unique);
    // Another form of a word ranks before a typo, at the same rank otherwise.
    return [{ entry: { ...shown, marks: unique }, rank: 2 * rank + (hasTypo ? 1 : 0) }];
  });
  return [...ranked(exact), ...ranked(near)].slice(0, MAX_RESULTS);
};

/**
 * What the palette shows of an entry. For a query, a result also names its page, so the palette
 * lists a page's headings under it, and the words to mark; the list before a query has neither.
 */
const toResult = (entry: SearchEntry, page: string | undefined): DocsSearchResult => ({
  href: entry.id,
  label: entry.label,
  detail: entry.detail,
  group: entry.group,
  ...(page === undefined ? {} : { page }),
  ...(entry.marks === undefined ? {} : { marks: entry.marks }),
});

/** The name of the page an entry is on: a page's own label, a heading's page; none for the host's. */
const pageOf = (entry: SearchEntry, indexed: ReadonlyMap<string, SearchEntry>) => {
  if (entry.kind === "page") return entry.label;
  if (entry.kind !== "heading") return undefined;
  const id = entry.id.slice(0, Math.max(0, entry.id.indexOf("#")));
  return indexed.get(id)?.label;
};

/**
 * The search the chrome's palette calls, over the entries of each language: `entries` gives a
 * language's, and each is built once, when first asked. A language the site does not have is
 * searched in the default one. The host loads this with a dynamic `import()`, so the text of every
 * page reaches a visitor who searches, not one who only reads.
 */
export const createDocsFinder = <L extends string>(
  nav: SiteNav<L>,
  entries: (locale: L) => readonly SearchEntry[],
): DocsFind => {
  const indexes = new Map<
    L,
    { entries: readonly SearchEntry[]; pages: ReadonlyMap<string, SearchEntry> }
  >();
  const indexOf = (locale: L) => {
    const known = indexes.get(locale);
    if (known !== undefined) return known;
    const built = entries(locale);
    const pages = new Map(
      built.filter((entry) => entry.kind === "page").map((entry) => [entry.id, entry]),
    );
    const made = { entries: built, pages };
    indexes.set(locale, made);
    return made;
  };
  return (query, locale) => {
    const language = nav.locales.LOCALES.find((candidate) => candidate === locale);
    const { entries: all, pages } = indexOf(language ?? nav.locales.DEFAULT_LOCALE);
    const isQuery = query.trim() !== "";
    return searchIndex(all, query).map((entry) =>
      toResult(entry, isQuery ? pageOf(entry, pages) : undefined),
    );
  };
};
