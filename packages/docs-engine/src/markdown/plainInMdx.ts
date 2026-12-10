import { atxHeading, fenceAfter } from "./headings";
import { matchDirective } from "./prepare";

// A Markdown file means the same wherever it is included. An MDX page reads `{` as the start of an
// expression and `<` as the start of a tag, where Markdown, as the renderer reads it, shows both as
// text (it shows raw HTML, comments and `<https://…>` as they are written, too). So a `.md` file
// included into an `.mdx` page has a backslash put before each `{`, `}` and `<` outside code, which
// MDX reads as that character and the renderer shows as it: the page shows what the file's own page
// shows. Where that cannot be done, the include stops the build at the line, never shows otherwise.

/** A line of an included Markdown file that cannot mean the same in an MDX page, and why. */
export interface NotPlainInMdx {
  /** The line, counted from 1. */
  readonly line: number;
  readonly reason: string;
}

/** The characters MDX reads as code and Markdown as text. */
const MDX_ONLY = "{}<";

/** Whether the character at `at` follows an odd number of backslashes, so it is escaped. */
const isEscaped = (text: string, at: number): boolean => {
  let slashes = 0;
  while (at - slashes - 1 >= 0 && text[at - slashes - 1] === "\\") slashes++;
  return slashes % 2 === 1;
};

/** The length of the run of backticks that starts at `at`. */
const tickRun = (text: string, at: number): number => {
  let end = at;
  while (text[end] === "`") end++;
  return end - at;
};

/**
 * The ranges of a paragraph that are code spans: a run of backticks to the next run of as many. Where
 * each run closes is looked up by its length, a cursor for each going only forward: one pass.
 */
const codeSpans = (line: string): [number, number][] => {
  const runs = new Map<number, number[]>();
  for (let at = 0; at < line.length;) {
    const length = tickRun(line, at);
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
  const spans: [number, number][] = [];
  for (let at = 0; at < line.length;) {
    const length = tickRun(line, at);
    // An escaped backtick opens nothing; the rest of its run may.
    if (length === 0 || (isEscaped(line, at) && length === 1)) {
      at += Math.max(length, 1);
      continue;
    }
    const start = isEscaped(line, at) ? at + 1 : at;
    const open = length - (start - at);
    const list = runs.get(open) ?? [];
    let cursor = cursors.get(open) ?? 0;
    while (cursor < list.length && (list[cursor] ?? 0) < start + open) cursor++;
    cursors.set(open, cursor);
    const close = list[cursor];
    if (close === undefined) {
      at += length;
      continue;
    }
    spans.push([start, close + open]);
    at = close + open;
  }
  return spans;
};

/** The start of a list item or a quote, after up to three spaces. */
const BLOCK_START = /^ {0,3}(?:[-*+][ \t]|\d{1,9}[.)][ \t]|>)/;

/** The `>` that starts a quote's line, after up to three spaces, and one blank after it. */
const QUOTE = /^ {0,3}>[ \t]?/;

/**
 * The Markdown of an MDX page with each container's opening line as the engine reads it: an MDX
 * page writes the braces and angle brackets of `:::warning\{title="…"\}` escaped, so MDX reads
 * them as text, and the engine gets `:::warning{title="…"}`. Lines in code fences stay as written.
 */
export const directivesInMdx = (markdown: string): string => {
  if (!markdown.includes(":::")) return markdown;
  let fence: string | undefined;
  return markdown
    .split("\n")
    .map((line) => {
      const before = fence;
      fence = fenceAfter(line, fence);
      if (before !== undefined || fence !== undefined || !/\\[{}<]/.test(line)) return line;
      const read = line.replaceAll(/\\([{}<])/g, "$1");
      return matchDirective(read) === undefined ? line : read;
    })
    .join("\n");
};

/** How many times `$$` is written in a text. */
const displayMarks = (text: string): number => text.split("$$").length - 1;

/**
 * An included Markdown file, already expanded, as text an MDX page reads the same: a backslash
 * before each `{`, `}` and `<` outside code fences and code spans. A formula (between dollar signs)
 * or a link address in angle brackets beside such a character cannot be kept the same, as a
 * backslash would change the formula or the address: that line is given back instead.
 */
export const plainInMdx = (markdown: string): string | NotPlainInMdx => {
  const lines = markdown.split("\n");
  const outs = lines.slice();
  // Each line's text outside code, for the checks below.
  const texts = lines.map(() => "");
  let fence: string | undefined;
  // The lines of the paragraph being read: a code span may run over several of them.
  let block: number[] = [];
  const flush = (): void => {
    if (block.length === 0) return;
    const joined = block.map((index) => lines[index] ?? "").join("\n");
    let out = "";
    let text = "";
    let at = 0;
    for (const [start, end] of [
      ...codeSpans(joined),
      [joined.length, joined.length] as [number, number],
    ]) {
      const piece = joined.slice(at, start);
      text += piece;
      for (let offset = 0; offset < piece.length; offset++) {
        const ch = piece[offset] ?? "";
        out += MDX_ONLY.includes(ch) && !isEscaped(piece, offset) ? `\\${ch}` : ch;
      }
      out += joined.slice(start, end);
      // Code holds no text to check, only its line breaks, so the lines stay in step.
      text += joined.slice(start, end).replaceAll(/[^\n]/g, "");
      at = end;
    }
    const outLines = out.split("\n");
    const textLines = text.split("\n");
    for (const [k, index] of block.entries()) {
      outs[index] = outLines[k] ?? "";
      texts[index] = textLines[k] ?? "";
    }
    block = [];
  };
  // The lines that open a container (`:::warning{title="…"}`), which the engine reads, not MDX.
  const directives = new Set<number>();
  const lookalikes = new Set<number>();
  for (const [index, line] of lines.entries()) {
    const before = fence;
    fence = fenceAfter(line, fence);
    const first = lines[block[0] ?? -1];
    // A fence, a blank line and a heading end a paragraph; a heading is one of its own.
    if (before !== undefined || fence !== undefined || line.trim() === "") {
      flush();
      continue;
    }
    // Text written to look like a container with escaped braces (`:::tip\{x\}`) would be one in an
    // MDX page, where that is how a container is written.
    if (/\\[{}<]/.test(line) && matchDirective(line.replaceAll(/\\([{}<])/g, "$1")) !== undefined) {
      lookalikes.add(index);
    }
    if (matchDirective(line) !== undefined) {
      // Every brace and angle bracket of the line escaped, so MDX reads it as text, and
      // `directivesInMdx` gives the engine the line as written. One already escaped could not be
      // told apart from those, so such a line stops the build.
      flush();
      directives.add(index);
      outs[index] = line.replaceAll(/[{}<]/g, (ch) => `\\${ch}`);
    } else if (atxHeading(line) !== undefined) {
      flush();
      block = [index];
      flush();
    } else if (
      first !== undefined &&
      QUOTE.test(first) &&
      QUOTE.test(line) &&
      !BLOCK_START.test(line.replace(QUOTE, "")) &&
      atxHeading(line.replace(QUOTE, "")) === undefined
    ) {
      // A quote's next line of the same paragraph: a code span may run on into it.
      block.push(index);
    } else if (BLOCK_START.test(line)) {
      // A list item or a quote starts a paragraph of its own.
      flush();
      block = [index];
    } else {
      block.push(index);
    }
  }
  flush();

  let inDisplayMath = false;
  for (const [index, line] of lines.entries()) {
    if (lookalikes.has(index)) {
      return {
        line: index + 1,
        reason:
          "a line reads as a container with escaped braces, which an MDX page would draw as a container; write the braces without backslashes, or put the line in code",
      };
    }
    if (directives.has(index) && /\\[{}<]/.test(line)) {
      return {
        line: index + 1,
        reason:
          "a container line holds an escaped {, } or <, which an MDX page cannot keep apart from its attributes; write it without the backslash",
      };
    }
    const text = texts[index] ?? "";
    const opensMath = displayMarks(text) % 2 === 1;
    const touched = outs[index] !== line;
    if (touched && (inDisplayMath || opensMath || text.includes("$"))) {
      return {
        line: index + 1,
        reason:
          "a formula or a dollar sign is on a line with {, } or <, which an MDX page reads as code; " +
          "write \\$ for a dollar sign, or move the formula into the .mdx page and escape its braces there",
      };
    }
    if (touched && text.includes("](<")) {
      return {
        line: index + 1,
        reason:
          "a link address is written in angle brackets, which an MDX page reads as a tag; write the address without them",
      };
    }
    if (opensMath) inDisplayMath = !inDisplayMath;
  }
  return outs.join("\n");
};
