import type { SitePage } from "./config";

// The pages an address that has no page may have meant: `/docs/dockr` the page `deployment/docker`.
// Pure: the not-found page asks it with the address the browser is at.

/** Words of a path or a label: runs of letters and digits, in lower case, at most 40 characters each. */
export const wordsOf = (text: string): string[] => {
  const words: string[] = [];
  let word = "";
  for (const ch of text.toLowerCase()) {
    if (/[\p{L}\p{N}]/u.test(ch)) {
      word += ch;
    } else if (word !== "") {
      words.push(word.slice(0, 40));
      word = "";
    }
  }
  if (word !== "") words.push(word.slice(0, 40));
  return words;
};

/**
 * The number of letters to add, take out or change to turn `a` into `b`, or `limit + 1` once it
 * is more than `limit`: one row of the table at a time, so it takes the product of the two lengths.
 */
export const editDistance = (a: string, b: string, limit: number): number => {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      // Every cell read here was written in this row or the one before.
      const above = previous[j] ?? i;
      const left = row[j - 1] ?? i;
      const diagonal = previous[j - 1] ?? i;
      const value = Math.min(above + 1, left + 1, diagonal + cost);
      row.push(value);
      least = Math.min(least, value);
    }
    if (least > limit) return limit + 1;
    previous = row;
  }
  return Math.min(previous[b.length] ?? limit + 1, limit + 1);
};

/** How near a word of the address is to a word of a page: 1 the same, ½ a slip of the keyboard. */
const nearness = (wanted: string, word: string): number => {
  if (wanted === word) return 1;
  if (wanted.length >= 4 && word.length >= 4) {
    if (word.startsWith(wanted) || wanted.startsWith(word)) return 0.75;
    const slips = wanted.length >= 7 ? 2 : 1;
    if (editDistance(wanted, word, slips) <= slips) return 0.5;
  }
  return 0;
};

/** What `suggestPages` takes besides the pages and the address. */
export interface SuggestOptions<P extends SitePage> {
  /** Words of every address, such as the documentation's `docs` and a language's `zh`. */
  readonly ignore?: readonly string[];
  /** A page's label in the language being read. */
  readonly labelOf?: (page: P) => string;
  /** How many pages at most. Default 3. */
  readonly limit?: number;
}

/**
 * The pages an address that has none may have meant, the nearest first, at most `limit`: each
 * word of the address that a page's address or label has, or nearly has, counts for the page.
 * Words of the documentation's own address (`docs`) count for none. Ties keep the sidebar's order.
 */
export const suggestPages = <P extends SitePage>(
  pages: readonly P[],
  pathname: string,
  { ignore = [], labelOf = (page) => page.label, limit = 3 }: SuggestOptions<P> = {},
): P[] => {
  const skip = new Set(ignore.map((word) => word.toLowerCase()));
  const wanted = [...new Set(wordsOf(pathname.slice(0, 200)))].filter((word) => !skip.has(word));
  if (wanted.length === 0) return [];
  return pages
    .map((page, order) => {
      const words = [...wordsOf(page.slug), ...wordsOf(labelOf(page))];
      const score = wanted.reduce(
        (sum, word) => sum + Math.max(0, ...words.map((candidate) => nearness(word, candidate))),
        0,
      );
      return { page, order, score };
    })
    .filter((entry) => entry.score > 0)
    .toSorted((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((entry) => entry.page);
};
