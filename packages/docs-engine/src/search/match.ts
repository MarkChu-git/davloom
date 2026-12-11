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

/** The most characters of a query the search reads: a pasted page reads as its start. */
export const MAX_QUERY_LENGTH = 256;

/** The most distinct words of a query the search reads, so the work of a query stays small. */
export const MAX_QUERY_TERMS = 12;

/**
 * The words of a query, split at spaces, each once, and a run of Chinese or Japanese split into its
 * words. Only the first `MAX_QUERY_LENGTH` characters and `MAX_QUERY_TERMS` distinct words count.
 */
export const queryTerms = (query: string): QueryTerm[] => {
  // A word that the limit cuts in two is left out, unless it is the only one.
  const cut = query.slice(0, MAX_QUERY_LENGTH);
  const whole =
    query.length > MAX_QUERY_LENGTH && /\S/.test(query[MAX_QUERY_LENGTH] ?? "")
      ? cut.replace(/\S*$/, "") || cut
      : cut;
  const words = new Set(whole.toLowerCase().split(/\s+/).filter(Boolean));
  return [...words].slice(0, MAX_QUERY_TERMS).map((text) => {
    if (!UNSPACED.test(text)) return { text, parts: [text] };
    const parts = wordsOf(text);
    return { text, parts: parts.length > 0 ? parts : [text] };
  });
};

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

/** How many typos a word of the query may hold: none below five letters, one from five, two from eight. */
export const typosAllowed = (word: string): number =>
  !/^\p{L}+$/u.test(word) || UNSPACED.test(word) || word.length < 5 ? 0 : word.length >= 8 ? 2 : 1;

/** The shortest word of a text that a typo may lead to. */
const SHORTEST_TYPED = 4;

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

/** Whether a word of the query is in a text as typed: the exact tier of the search. */
export const holds = (term: QueryTerm, text: string): boolean => text.includes(term.text);

/**
 * How a word of the query meets a text (in lower case) and its words: as typed, then, only when
 * `fallback` lets it, by its stem or its Chinese words in any order, then with a typo; `undefined`
 * when it does not. A typo never leads to a word shorter than four letters.
 */
export const meet = (
  term: QueryTerm,
  text: string,
  words: () => readonly string[],
  fallback = true,
): Meeting | undefined => {
  if (holds(term, text)) return { closeness: Closeness.Exact, marks: [term.text] };
  if (!fallback) return undefined;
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
      word.length >= Math.max(SHORTEST_TYPED, term.text.length - limit) &&
      (editDistance(term.text, word, limit) <= limit ||
        (word.length > term.text.length &&
          editDistance(term.text, word.slice(0, term.text.length), limit) <= limit)),
  );
  return typed.length > 0 ? { closeness: Closeness.Typo, marks: typed } : undefined;
};

/** The start of each code point and its folded form: lower case, with no accents or other marks. */
const folded = (text: string): { folded: string; starts: number[]; ends: number[] } => {
  let out = "";
  const starts: number[] = [];
  const ends: number[] = [];
  for (let at = 0; at < text.length;) {
    const point = text.codePointAt(at) ?? 0;
    const size = point > 0xffff ? 2 : 1;
    const unit = text
      .slice(at, at + size)
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase();
    for (let index = 0; index < unit.length; index++) {
      starts.push(at);
      ends.push(at + size);
    }
    out += unit;
    at += size;
  }
  return { folded: out, starts, ends };
};

/** The places a cluster of characters as a reader sees one (a grapheme) starts, and the text's end. */
const graphemeBounds = (text: string): number[] => {
  const bounds: number[] = [];
  if (typeof Intl === "object" && typeof Intl.Segmenter === "function") {
    for (const { index } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
      text,
    )) {
      bounds.push(index);
    }
  } else {
    for (let at = 0; at < text.length;) {
      const point = text.codePointAt(at) ?? 0;
      if (!/\p{M}/u.test(String.fromCodePoint(point)) || at === 0) bounds.push(at);
      at += point > 0xffff ? 2 : 1;
    }
  }
  bounds.push(text.length);
  return bounds;
};

/**
 * A text cut into what to show plainly and what to mark, in order; joined, it is the text again.
 * Each mark is found case-blind and accent-blind (`İ` and `i̇`, `é` and `é` written as `e` and an
 * accent), the longest first where two start at one place, as Fumadocs' `buildRegexFromQuery`
 * (fumadocs-core/src/search/highlight.ts, MIT) orders its pattern; no pattern is built from the
 * words. A mark covers whole graphemes, so an accent stays with its letter.
 */
export const markedParts = (
  text: string,
  marks: readonly string[] | undefined,
): { text: string; isMarked: boolean }[] => {
  const keys = [
    ...new Set((marks ?? []).map((mark) => folded(mark).folded).filter((key) => key !== "")),
  ].toSorted((a, b) => b.length - a.length);
  if (keys.length === 0) return text === "" ? [] : [{ text, isMarked: false }];
  const { folded: haystack, starts, ends } = folded(text);
  const bounds = graphemeBounds(text);
  const ranges: [number, number][] = [];
  for (let at = 0; at < haystack.length;) {
    const key = keys.find((candidate) => haystack.startsWith(candidate, at));
    if (key === undefined) {
      at++;
      continue;
    }
    let from = starts[at] ?? 0;
    let to = ends[at + key.length - 1] ?? text.length;
    from = bounds.findLast((bound) => bound <= from) ?? 0;
    to = bounds.find((bound) => bound >= to) ?? text.length;
    const last = ranges.at(-1);
    if (last !== undefined && from <= last[1]) last[1] = Math.max(last[1], to);
    else ranges.push([from, to]);
    at += key.length;
  }
  const parts: { text: string; isMarked: boolean }[] = [];
  let at = 0;
  for (const [from, to] of ranges) {
    if (from > at) parts.push({ text: text.slice(at, from), isMarked: false });
    parts.push({ text: text.slice(from, to), isMarked: true });
    at = to;
  }
  if (at < text.length) parts.push({ text: text.slice(at), isMarked: false });
  return parts;
};
