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

/** The shortest stem a typo is counted in, when the word of the query has an ending. */
const SHORTEST_TYPO_STEM = 6;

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

/**
 * The endings a stem takes in the words that are its forms: `configur` is in `configure`,
 * `configured` and `configuration`, `recording` in `recordings`. A word the stem only starts
 * (`open` in `openapi`, `work` in `workers` or `workflow`) is another word.
 */
const ENDINGS = [
  "",
  "s",
  "es",
  "e",
  "ed",
  "ing",
  "ings",
  "y",
  "ies",
  "ly",
  "ion",
  "ions",
  "ation",
  "ations",
  "ment",
  "ments",
];

/** Whether a word of a text is the stem with one of the endings of its forms. */
export const isFormOf = (word: string, stem: string): boolean =>
  word.startsWith(stem) && ENDINGS.includes(word.slice(stem.length));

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
    const formed = words().filter((word) => isFormOf(word, stem));
    if (formed.length > 0) return { closeness: Closeness.Form, marks: formed };
  }
  // A word with an ending holds a typo from one letter more (`fills` none, so it is no typo of
  // `falls`; `wirting` one, for `writing`), two letters swapped aside (`flies` for `files`), and a typo is also counted between the stems, so
  // `recordigns` finds `recording`.
  const whole = stem === term.text ? typosAllowed(term.text) : typosAllowed(term.text.slice(0, -1));
  // A typo between stems needs a stem of six letters: `mount` is one typo from `count`.
  const stemmed = stem === term.text || stem.length < SHORTEST_TYPO_STEM ? 0 : typosAllowed(stem);
  // Two letters swapped is the commonest typo, and is one from five letters, ending or not.
  const swaps = typosAllowed(term.text) > 0;
  if (whole === 0 && stemmed === 0 && !swaps) return undefined;
  // A word with an ending is a whole word, not the start of one being typed: no typo in a start.
  const hasEnding = stem !== term.text;
  const typed = words().filter(
    (word) =>
      isNear(term.text, word, whole, !hasEnding) ||
      isNear(stem, stemOf(word), stemmed, false) ||
      (swaps && isSwap(term.text, word)),
  );
  return typed.length > 0 ? { closeness: Closeness.Typo, marks: typed } : undefined;
};

/** Whether two words differ by two letters next to each other swapped, and by nothing else. */
export const isSwap = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  return (
    at < a.length &&
    a[at] === b[at + 1] &&
    a[at + 1] === b[at] &&
    a.slice(at + 2) === b.slice(at + 2)
  );
};

/**
 * Whether a word is at most `limit` typos from the query's word, and four letters long at least:
 * the word itself, or, when `byStart`, its start as long as the query.
 */
const isNear = (query: string, word: string, limit: number, byStart: boolean): boolean =>
  limit > 0 &&
  word.length >= Math.max(SHORTEST_TYPED, query.length - limit) &&
  (editDistance(query, word, limit) <= limit ||
    (byStart &&
      word.length > query.length &&
      editDistance(query, word.slice(0, query.length), limit) <= limit));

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
      .toLowerCase()
      // A Greek word's last sigma is `ς` in lower case and `σ` elsewhere: both are one letter.
      .replaceAll("ς", "σ");
    for (let index = 0; index < unit.length; index++) {
      starts.push(at);
      ends.push(at + size);
    }
    out += unit;
    at += size;
  }
  return { folded: out, starts, ends };
};

/** The splitter of graphemes, made once; `null` where the runtime has none. */
let graphemes: Intl.Segmenter | null | undefined;
const graphemeSegmenter = (): Intl.Segmenter | null => {
  if (graphemes === undefined) {
    graphemes =
      typeof Intl === "object" && typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
        : null;
  }
  return graphemes;
};

/**
 * For each place in a text, where the grapheme (a cluster of characters as a reader sees one) it
 * is in starts and where the next one starts at or after it, found in one pass each way.
 */
const graphemeEdges = (text: string): { startOf: number[]; endOf: number[] } => {
  const isBound: boolean[] = Array.from({ length: text.length + 1 }, () => false);
  isBound[text.length] = true;
  const split = graphemeSegmenter();
  if (split === null) {
    // Without a segmenter, a grapheme is a code point and the marks (accents) after it.
    for (let at = 0; at < text.length;) {
      const point = text.codePointAt(at) ?? 0;
      if (at === 0 || !/\p{M}/u.test(String.fromCodePoint(point))) isBound[at] = true;
      at += point > 0xffff ? 2 : 1;
    }
  } else {
    for (const { index } of split.segment(text)) isBound[index] = true;
  }
  const startOf: number[] = [];
  let last = 0;
  for (let at = 0; at <= text.length; at++) {
    if (isBound[at]) last = at;
    startOf.push(last);
  }
  const endOf: number[] = Array.from({ length: text.length + 1 }, () => text.length);
  let next = text.length;
  for (let at = text.length; at >= 0; at--) {
    if (isBound[at]) next = at;
    endOf[at] = next;
  }
  return { startOf, endOf };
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
  const { startOf, endOf } = graphemeEdges(text);
  const ranges: [number, number][] = [];
  for (let at = 0; at < haystack.length;) {
    const key = keys.find((candidate) => haystack.startsWith(candidate, at));
    if (key === undefined) {
      at++;
      continue;
    }
    const from = startOf[starts[at] ?? 0] ?? 0;
    const to = endOf[ends[at + key.length - 1] ?? text.length] ?? text.length;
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
