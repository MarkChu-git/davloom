/** A heading in a Markdown file, with the anchor the renderer gives it. */
export interface DocHeading {
  readonly id: string;
  /** What a reader sees: the heading's text without links' addresses, code ticks and the marks below. */
  readonly text: string;
  readonly level: number;
  /** Where the heading's line is in the file, counted from 0. */
  readonly line: number;
  /**
   * Where the heading shows, when its author said: `[!toc]` at its end keeps it out of the table of
   * contents (`"hidden"`), and `[toc]` keeps it only there (`"only"`), for a heading a component draws.
   */
  readonly toc?: "hidden" | "only";
  /**
   * The anchor the heading had before anchors kept the letters of every script, where that was
   * another one and no heading of the page has it now: a link written then still finds the heading.
   */
  readonly legacyId?: string;
}

/**
 * What `headingSlug` takes out of a heading's text: everything but letters, marks, decimal digits,
 * connector punctuation (`_`), spaces and hyphens. It is the rule of github-slugger, which GitHub
 * and Fumadocs use (github-slugger, ISC; apps/site/THIRD_PARTY.md), written with Unicode properties
 * instead of github-slugger's generated table: the two agree on every character of Unicode 13, the
 * version of that table, and this one also keeps the letters added since. One class of characters,
 * so a replace costs one pass over the text.
 */
const NOT_IN_SLUG = /[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc} -]/gu;

/**
 * The anchor of a heading's text, as GitHub and Fumadocs write it (github-slugger): lower case,
 * without punctuation and symbols, and each space a hyphen. Letters of every script stay, so a
 * Chinese heading has an anchor of its own words.
 */
export const headingSlug = (text: string): string =>
  text.trim().toLowerCase().replace(NOT_IN_SLUG, "").replaceAll(" ", "-");

/**
 * The anchor this engine gave a heading before `headingSlug` followed GitHub: lower case, and runs
 * of anything but a-z and 0-9 one hyphen, quotes dropped. Kept to find the heading that a link
 * written then names (`legacyId`).
 */
export const asciiSlug = (text: string): string => {
  let out = "";
  let gap = false;
  for (const ch of text.toLowerCase()) {
    if (ch === "'" || ch === '"') continue;
    if ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9")) {
      if (gap && out !== "") out += "-";
      out += ch;
      gap = false;
    } else {
      gap = true;
    }
  }
  return out;
};

/** What the end of a heading's text asked for, and where the text before those marks ends. */
export interface HeadingMarks {
  /** Where the marks, and the blanks before them, start: the length of the text when it has none. */
  readonly end: number;
  /** `[#install]`: the anchor the author chose. */
  readonly id?: string;
  readonly toc?: "hidden" | "only";
}

const isBlank = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch);

const NOT_IN_ANCHOR = "{}<>\"'`\\#[]";

/** Whether a chosen anchor is one word without a character that MDX, HTML or a link would read. */
const isAnchorWord = (word: string): boolean => {
  for (const ch of word) if (isBlank(ch) || NOT_IN_ANCHOR.includes(ch)) return false;
  return true;
};

/** Text with each backslash escape of an ASCII punctuation character read as that character. */
export const unescapeMarkdown = (text: string): string => {
  let out = "";
  for (let at = 0; at < text.length; at++) {
    const ch = text[at];
    const next = text[at + 1];
    if (ch === "\\" && next !== undefined && isAsciiPunctuation(next)) {
      out += next;
      at++;
    } else {
      out += ch;
    }
  }
  return out;
};

const isAsciiPunctuation = (ch: string): boolean => {
  const code = ch.charCodeAt(0);
  return (
    (code >= 33 && code <= 47) ||
    (code >= 58 && code <= 64) ||
    (code >= 91 && code <= 96) ||
    (code >= 123 && code <= 126)
  );
};

/**
 * The marks Fumadocs reads at the end of a heading: `[#id]` for its anchor, `[!toc]` to keep it out
 * of the table of contents and `[toc]` to keep it only there, in any order, each once. Read from the
 * end, one mark at a time, so a long heading costs one pass.
 */
export const headingMarks = (text: string): HeadingMarks => {
  let end = text.length;
  let id: string | undefined;
  let toc: "hidden" | "only" | undefined;
  for (;;) {
    let close = end;
    while (close > 0 && isBlank(text[close - 1])) close--;
    if (close < 2 || text[close - 1] !== "]") break;
    const open = text.lastIndexOf("[", close - 2);
    if (open === -1) break;
    const inside = text.slice(open + 1, close - 1);
    const chosen = inside.startsWith("#") ? inside.slice(1).trim() : "";
    // An anchor is one word an address and an MDX page take as it is: no blank, quote, brace,
    // angle bracket, backtick or backslash. A mark that has one is text, not a mark.
    if (chosen !== "" && !isAnchorWord(chosen)) break;
    if (id === undefined && chosen !== "") id = chosen;
    else if (toc === undefined && (inside === "!toc" || inside === "toc")) {
      toc = inside === "toc" ? "only" : "hidden";
    } else break;
    end = open;
    while (end > 0 && isBlank(text[end - 1])) end--;
  }
  // A heading that is nothing but marks keeps them as its text.
  if (end === 0) return { end: text.length };
  return {
    end,
    ...(id === undefined ? {} : { id }),
    ...(toc === undefined ? {} : { toc }),
  };
};

/** `[text](url)` turned into `text`, scanning once from left to right. */
const withoutLinks = (text: string): string => {
  let out = "";
  let at = 0;
  let close = -1;
  let paren = -1;
  while (at < text.length) {
    const open = text.indexOf("[", at);
    if (open === -1) break;
    if (close < open) close = text.indexOf("]", open + 1);
    if (close === -1) break;
    if (text[close + 1] !== "(") {
      out += text.slice(at, open + 1);
      at = open + 1;
      continue;
    }
    if (paren < close) paren = text.indexOf(")", close + 2);
    if (paren === -1) break;
    out += text.slice(at, open) + text.slice(open + 1, close);
    at = paren + 1;
  }
  return out + text.slice(at);
};

/**
 * The level and text of an ATX heading line (`## Title ##`), or undefined for any other line.
 * Done by hand, not with one regular expression, so a long line of `#` or spaces costs a single pass.
 */
export const atxHeading = (line: string): { level: number; text: string } | undefined => {
  let level = 0;
  while (level < line.length && line[level] === "#") level++;
  if (level < 1 || level > 6 || !/\s/.test(line[level] ?? "")) return undefined;
  const rest = line.slice(level);
  const body = rest.trimStart();
  let end = body.trimEnd().length;
  while (end > 0 && body[end - 1] === "#") end--;
  const closed = body.slice(0, end).trimEnd();
  // A line holding nothing but `#` or spaces still counts, as the regular expression it replaces
  // counted it: the text is its first `#`, or, when only blanks follow the `#`s, the last one of
  // them that is no line break and is not the first (the first is the space the heading needs).
  let blank = rest.length - 1;
  while (blank > 0 && /[\n\r\u2028\u2029]/.test(rest[blank] ?? "")) blank--;
  const text = closed || (body === "" ? (blank > 0 ? (rest[blank] ?? "") : "") : body.slice(0, 1));
  return text === "" || /[\r\u2028\u2029]/.test(text) ? undefined : { level, text };
};

/**
 * Counts anchors as github-slugger does: an anchor already taken gets `-1`, `-2` and so on after it,
 * the first number that is not taken yet.
 */
const slugger = (): ((base: string) => string) => {
  const occurrences = new Map<string, number>();
  return (base) => {
    let result = base;
    while (occurrences.has(result)) {
      const count = (occurrences.get(base) ?? 0) + 1;
      occurrences.set(base, count);
      result = `${base}-${count}`;
    }
    occurrences.set(result, 0);
    return result;
  };
};

/**
 * The headings of a Markdown file, outside code fences, with a number added to a repeated anchor.
 * A heading with no letter or digit at all is a "section".
 */
export const headingsOf = (markdown: string): DocHeading[] => {
  const unique = slugger();
  const legacyCounts = new Map<string, number>();
  const found: (DocHeading & { readonly old: string })[] = [];
  let fence: string | undefined;
  for (const [number, line] of markdown.split("\n").entries()) {
    const opening = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (opening !== undefined) {
      if (fence === undefined) fence = opening;
      else if (opening.startsWith(fence)) fence = undefined;
      continue;
    }
    if (fence !== undefined) continue;
    const heading = atxHeading(line);
    if (heading === undefined) continue;
    const unlinked = withoutLinks(heading.text);
    // The marks are read before the code ticks go, so a mark written inside code (`[toc]`) is text.
    const marks = headingMarks(unlinked);
    const written = unlinked.replace(/`/g, "");
    const text = unescapeMarkdown(unlinked.slice(0, marks.end).replace(/`/g, ""));
    // Every anchor goes through one count, a chosen one too: a chosen anchor that an earlier
    // heading has gets a number, as a repeated heading does, so no two headings share an anchor.
    const id = unique(marks.id ?? (headingSlug(text) || "section"));
    const base = asciiSlug(written) || "section";
    const seen = legacyCounts.get(base) ?? 0;
    legacyCounts.set(base, seen + 1);
    found.push({
      id,
      text,
      level: heading.level,
      line: number,
      ...(marks.toc === undefined ? {} : { toc: marks.toc }),
      old: seen === 0 ? base : `${base}-${seen}`,
    });
  }
  const ids = new Set(found.map((heading) => heading.id));
  const olds = new Map<string, number>();
  for (const heading of found) olds.set(heading.old, (olds.get(heading.old) ?? 0) + 1);
  return found.map(({ old, ...heading }) =>
    old === heading.id || ids.has(old) || olds.get(old) !== 1
      ? heading
      : { ...heading, legacyId: old },
  );
};
