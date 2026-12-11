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

/** A character a chosen anchor may hold: a letter, mark or digit of any script, `-`, `_`, `.` or `:`. */
const ANCHOR_CHARACTER = /^[\p{L}\p{M}\p{Nd}_.:-]$/u;

/**
 * Whether a chosen anchor is made only of characters that mean the same in an address, in HTML and
 * in Markdown and MDX text: a quote, an entity (`&quot;`), emphasis (`*x*`), a strikethrough or a
 * formula would be read by the renderer, and the page's anchor would differ from its outline's.
 */
const isAnchorWord = (word: string): boolean => {
  for (const ch of word) if (!ANCHOR_CHARACTER.test(ch)) return false;
  return true;
};

/** Whether the character at `at` follows an odd number of backslashes, so it is escaped. */
const isEscaped = (text: string, at: number): boolean => {
  let slashes = 0;
  while (at - slashes - 1 >= 0 && text[at - slashes - 1] === "\\") slashes++;
  return slashes % 2 === 1;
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
    // An escaped bracket (`\[#id]`, `[#id\]`) is text the author wanted to show.
    if (open === -1 || isEscaped(text, open) || isEscaped(text, close - 1)) break;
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

/** A piece of a heading's text: what a reader sees, or a bracket or parenthesis a link may be made of. */
type Piece = { readonly text: string } | { readonly mark: "[" | "]" | "(" | ")" };

/** The length of the run of backticks that starts at `at`. */
const tickRun = (text: string, at: number): number => {
  let end = at;
  while (text[end] === "`") end++;
  return end - at;
};

/**
 * The pieces of a heading's text, read left to right once as CommonMark reads inline text: a
 * backslash before ASCII punctuation is that character; a code span (`` `x` ``, closed by a run of
 * as many backticks) is its content as written, with no escape read in it; an unescaped bracket or
 * parenthesis outside code is a mark a link may use. Where each run of backticks closes is looked up
 * by its length, a cursor for each length going only forward, so a line of many runs costs one pass.
 */
const pieces = (raw: string): Piece[] => {
  // Every run of backticks, by its length: where each starts, in order.
  const runs = new Map<number, number[]>();
  for (let at = 0; at < raw.length;) {
    const length = tickRun(raw, at);
    if (length === 0) {
      at++;
      continue;
    }
    const list = runs.get(length) ?? [];
    list.push(at);
    runs.set(length, list);
    at += length;
  }
  const cursors = new Map<number, number>();
  /** The start of the first run of exactly `length` backticks at or after `from`, or -1. */
  const closer = (length: number, from: number): number => {
    const list = runs.get(length) ?? [];
    let cursor = cursors.get(length) ?? 0;
    while (cursor < list.length && (list[cursor] ?? 0) < from) cursor++;
    cursors.set(length, cursor);
    return list[cursor] ?? -1;
  };

  const out: Piece[] = [];
  let text = "";
  const flush = (): void => {
    if (text !== "") out.push({ text });
    text = "";
  };
  for (let at = 0; at < raw.length;) {
    const ch = raw[at] ?? "";
    const next = raw[at + 1];
    if (ch === "\\" && next !== undefined && isAsciiPunctuation(next)) {
      text += next;
      at += 2;
    } else if (ch === "`") {
      const length = tickRun(raw, at);
      const close = closer(length, at + length);
      if (close === -1) {
        text += raw.slice(at, at + length);
      } else {
        const code = raw.slice(at + length, close);
        // One space at each end is taken off when both are there and the code is not only spaces.
        const padded =
          code.length > 1 && code.startsWith(" ") && code.endsWith(" ") && code.trim() !== "";
        text += padded ? code.slice(1, -1) : code;
        at = close;
      }
      at += length;
    } else if (ch === "[" || ch === "]" || ch === "(" || ch === ")") {
      flush();
      out.push({ mark: ch });
      at++;
    } else {
      text += ch;
      at++;
    }
  }
  flush();
  return out;
};

/** A piece as a reader sees it. */
const shown = (piece: Piece | undefined): string =>
  piece === undefined ? "" : "mark" in piece ? piece.mark : piece.text;

/**
 * What a reader sees of a heading's text: escapes read, code spans as their content, and each link
 * `[text](address)` as its text. Escaped brackets and those inside code are text, never a link.
 */
export const headingText = (raw: string): string => {
  const list = pieces(raw);
  // For each piece, the index of the next `]` and the next `)` at or after it, so finding a link's
  // end never scans the same pieces twice.
  const nextOf = (mark: "]" | ")"): number[] => {
    const next = Array.from<number>({ length: list.length + 1 }).fill(-1);
    for (let index = list.length - 1; index >= 0; index--) {
      const piece = list[index];
      next[index] =
        piece !== undefined && "mark" in piece && piece.mark === mark
          ? index
          : (next[index + 1] ?? -1);
    }
    return next;
  };
  const nextClose = nextOf("]");
  const nextParen = nextOf(")");

  let out = "";
  for (let index = 0; index < list.length; index++) {
    const piece = list[index];
    if (piece !== undefined && "mark" in piece && piece.mark === "[") {
      const close = nextClose[index + 1] ?? -1;
      const after = list[close + 1];
      const paren = close === -1 ? -1 : (nextParen[close + 2] ?? -1);
      if (
        close !== -1 &&
        after !== undefined &&
        "mark" in after &&
        after.mark === "(" &&
        paren !== -1
      ) {
        // The link's text; a `[` inside it is text, as a link holds no other link.
        for (let inner = index + 1; inner < close; inner++) out += shown(list[inner]);
        index = paren;
        continue;
      }
    }
    out += shown(piece);
  }
  return out;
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
  // Up to three spaces may come before the `#`s, as CommonMark allows.
  let indent = 0;
  while (indent < 3 && line[indent] === " ") indent++;
  let level = 0;
  while (indent + level < line.length && line[indent + level] === "#") level++;
  if (level < 1 || level > 6 || !/\s/.test(line[indent + level] ?? "")) return undefined;
  const rest = line.slice(indent + level);
  const body = rest.trimStart();
  const trimmed = body.trimEnd().length;
  let hashes = trimmed;
  while (hashes > 0 && body[hashes - 1] === "#") hashes--;
  // A closing run of `#` counts only after a space or a tab: `# Learn C#` keeps its `#`.
  const end =
    hashes < trimmed && hashes > 0 && (body[hashes - 1] === " " || body[hashes - 1] === "\t")
      ? hashes
      : trimmed;
  const closed = hashes === 0 ? "" : body.slice(0, end).trimEnd();
  // A line holding nothing but `#` or spaces still counts: its text is those `#`s, or, when only
  // blanks follow the `#`s, the last of them that is no line break and is not the first (the first
  // is the space the heading needs), as the regular expression this replaces read it.
  let blank = rest.length - 1;
  while (blank > 0 && /[\n\r\u2028\u2029]/.test(rest[blank] ?? "")) blank--;
  const text =
    closed || (body === "" ? (blank > 0 ? (rest[blank] ?? "") : "") : body.slice(0, trimmed));
  return text === "" || /[\r\u2028\u2029]/.test(text) ? undefined : { level, text };
};

/** The run of backticks or tildes a line opens a code fence with, after up to three spaces. */
const fenceRun = (line: string): { run: string; rest: string } | undefined => {
  let indent = 0;
  while (indent < 3 && line[indent] === " ") indent++;
  const mark = line[indent];
  if (mark !== "`" && mark !== "~") return undefined;
  let end = indent;
  while (line[end] === mark) end++;
  return end - indent < 3 ? undefined : { run: line.slice(indent, end), rest: line.slice(end) };
};

/**
 * The code fence open after a line, given the one open before it (`undefined`: none), read as the
 * page's renderer reads fences (`matchFence` and `closesFence` in prepare.ts): a fence opens with
 * three or more backticks or tildes after up to three spaces, whatever its info string holds (a
 * backtick too: ```` ```js title="a`b" ```` is a fence), as long as it is one line; only a line of as
 * many or more of the same marks and nothing but spaces or tabs after them closes it, so a line such
 * as ```` ```js ```` inside a fence is code. A line is outside every fence when the fence open before
 * it and the one open after it are both `undefined`.
 */
export const fenceAfter = (line: string, open: string | undefined): string | undefined => {
  const found = fenceRun(line);
  if (open === undefined) {
    return found === undefined || /[\r\u2028\u2029]/.test(found.rest) ? undefined : found.run;
  }
  const closes =
    found !== undefined &&
    found.run[0] === open[0] &&
    found.run.length >= open.length &&
    /^[ \t]*$/.test(found.rest);
  return closes ? undefined : open;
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
    const before = fence;
    fence = fenceAfter(line, fence);
    if (before !== undefined || fence !== undefined) continue;
    const heading = atxHeading(line);
    if (heading === undefined) continue;
    // The marks are read on the text as written, so a mark inside code (`` `[toc]` ``) or escaped
    // (`\[toc]`) is text; then the text is read as a reader sees it.
    const marks = headingMarks(heading.text);
    const text = headingText(heading.text.slice(0, marks.end));
    const written = withoutLinks(heading.text).replace(/`/g, "");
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
