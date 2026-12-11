// How a word of the query meets the words of a text: as written, as the start of a word, by its
// stem, with a typo, or, for Chinese and Japanese, word by word as `Intl.Segmenter` splits it. All of
// it runs in the reader's browser, with no engine to download and no service to ask.

/** A letter of a script written without spaces between its words. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** The splitter of words, made once; `null` where the runtime has none. */
let segmenter: Intl.Segmenter | null | undefined;
const wordSegmenter = (): Intl.Segmenter | null => {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl === "object" && typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "word" })
        : null;
  }
  return segmenter;
};

/**
 * The words of a text, in lower case, each once: as `Intl.Segmenter` finds them, which also splits a
 * run of Chinese into its words, or at every character that is no letter or digit where the runtime
 * has no segmenter.
 */
export const wordsOf = (text: string): string[] => {
  const lower = text.toLowerCase();
  const found = new Set<string>();
  const split = wordSegmenter();
  if (split === null) {
    for (const word of lower.split(/[^\p{L}\p{N}]+/u)) if (word !== "") found.add(word);
  } else {
    for (const { segment, isWordLike } of split.segment(lower)) if (isWordLike) found.add(segment);
  }
  return [...found];
};

/** One word of the query: what the reader typed, and the words of it when it is Chinese or Japanese. */
export interface QueryTerm {
  /** The word in lower case, as typed between spaces. */
  readonly text: string;
  /** The words a run of Chinese or Japanese is made of; the word itself for any other script. */
  readonly parts: readonly string[];
}

/** The words of a query, split at spaces, and a run of Chinese or Japanese split into its words. */
export const queryTerms = (query: string): QueryTerm[] =>
  query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((text) => {
      if (!UNSPACED.test(text)) return { text, parts: [text] };
      const parts = wordsOf(text);
      return { text, parts: parts.length > 0 ? parts : [text] };
    });

/**
 * A word with one ending of English taken off (`recordings` → `recording`, `configuring` →
 * `configur`, `deleted` → `delet`), so the query finds the other forms of the word. A word of fewer
 * than four letters, or one in another script, stays as it is.
 */
export const stemOf = (word: string): string => {
  if (!/^[a-z]+$/.test(word) || word.length <= 4) return word;
  const cut = (ending: string, keep = 4) =>
    word.endsWith(ending) && word.length - ending.length >= keep
      ? word.slice(0, -ending.length)
      : undefined;
  return (
    (word.endsWith("ies") && word.length > 5 ? `${word.slice(0, -3)}y` : undefined) ??
    cut("ing") ??
    cut("ed") ??
    (/(?:sh|ch|[sxz])es$/.test(word) ? (cut("es") ?? word) : undefined) ??
    (/[^isu]s$/.test(word) ? cut("s") : undefined) ??
    word
  );
};

/**
 * The number of edits (insert, delete, replace, swap two letters next to each other) from one word
 * to the other, or `limit + 1` once it is more than `limit`: the optimal string alignment distance,
 * stopped as soon as a row of the table has no cell within the limit.
 */
export const editDistance = (a: string, b: string, limit: number): number => {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let cell = Math.min(
        (previous[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        cell = Math.min(cell, (before[j - 2] ?? 0) + 1);
      }
      row.push(cell);
      least = Math.min(least, cell);
    }
    if (least > limit) return limit + 1;
    before = previous;
    previous = row;
  }
  return Math.min(previous[b.length] ?? limit + 1, limit + 1);
};

/** How many typos a word of the query may hold: none below four letters, two from eight. */
export const typosAllowed = (word: string): number =>
  !/^\p{L}+$/u.test(word) || UNSPACED.test(word) || word.length < 4 ? 0 : word.length >= 8 ? 2 : 1;

/** How well a word of the query met a text: the higher, the closer. */
export const Closeness = {
  /** It is in the text as typed. */
  Exact: 3,
  /** Its stem starts a word of the text, or each word of a Chinese run is in the text. */
  Form: 2,
  /** A word of the text, or its start, is a typo or two away. */
  Typo: 1,
} as const;
export type Closeness = (typeof Closeness)[keyof typeof Closeness];

/** Where a word of the query met a text: how closely, and the words of the text to mark. */
export interface Meeting {
  readonly closeness: Closeness;
  readonly marks: readonly string[];
}

/**
 * How a word of the query meets a text (in lower case) and its words: as typed, then by its stem or
 * its Chinese words, then with a typo; `undefined` when it does not.
 */
export const meet = (
  term: QueryTerm,
  text: string,
  words: () => readonly string[],
): Meeting | undefined => {
  if (text.includes(term.text)) return { closeness: Closeness.Exact, marks: [term.text] };
  if (term.parts.length > 1 && term.parts.every((part) => text.includes(part))) {
    return { closeness: Closeness.Form, marks: term.parts };
  }
  const stem = stemOf(term.text);
  if (stem !== term.text) {
    const formed = words().filter((word) => word.startsWith(stem));
    if (formed.length > 0) return { closeness: Closeness.Form, marks: formed };
  }
  const limit = typosAllowed(term.text);
  if (limit === 0) return undefined;
  const typed = words().filter(
    (word) =>
      word.length >= term.text.length - limit &&
      (editDistance(term.text, word, limit) <= limit ||
        (word.length > term.text.length &&
          editDistance(term.text, word.slice(0, term.text.length), limit) <= limit)),
  );
  return typed.length > 0 ? { closeness: Closeness.Typo, marks: typed } : undefined;
};

/**
 * Port of `buildRegexFromQuery` from Fumadocs (fumadocs-core/src/search/highlight.ts, MIT): the
 * words to mark as one pattern, each escaped, longest first so a longer word wins over its start.
 */
export const markPattern = (marks: readonly string[]): RegExp | undefined => {
  const source = [...new Set(marks.filter(Boolean))]
    .toSorted((a, b) => b.length - a.length)
    .map((mark) => mark.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  return source === "" ? undefined : new RegExp(source, "giu");
};

/** A text cut into what to show plainly and what to mark, in order; joined, it is the text again. */
export const markedParts = (
  text: string,
  marks: readonly string[] | undefined,
): { text: string; isMarked: boolean }[] => {
  const pattern = markPattern(marks ?? []);
  if (pattern === undefined) return text === "" ? [] : [{ text, isMarked: false }];
  const parts: { text: string; isMarked: boolean }[] = [];
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    if (match[0] === "") continue;
    if (match.index > at) parts.push({ text: text.slice(at, match.index), isMarked: false });
    parts.push({ text: match[0], isMarked: true });
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at), isMarked: false });
  return parts;
};
