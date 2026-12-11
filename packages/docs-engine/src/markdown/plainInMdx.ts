import { atxHeading, fenceAfter } from "./headings";
import { directiveEnd, matchDirective } from "./prepare";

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

/**
 * The characters escaped outside code: those MDX reads as code, and a backtick that opens no code
 * span here. MDX reads a container's opening line (`:::warning\{…\}`) as text, so the paragraph it
 * sees runs on past that line, where a backtick left bare could close a span on a line after it.
 */
const ESCAPED = `${MDX_ONLY}\``;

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

const SPACE = /\s/;
const DIGIT = /\d/;

/**
 * Where the formula that starts at `at` (`$…$`) ends, read as the renderer reads one, or -1. Not
 * after a digit, not before a blank or another `$`; it ends at the next `$` on the line that is not
 * escaped, unless a blank comes before that `$`, or a `$` or a digit after it.
 */
const formulaEnd = (text: string, at: number): number => {
  const next = text[at + 1];
  if (
    text[at] !== "$" ||
    isEscaped(text, at) ||
    text[at - 1] === "$" ||
    next === undefined ||
    next === "$" ||
    SPACE.test(next) ||
    DIGIT.test(text[at - 1] ?? "")
  ) {
    return -1;
  }
  for (let index = at + 1; index < text.length; index++) {
    if (text[index] === "\n") return -1;
    if (text[index] !== "$" || isEscaped(text, index)) continue;
    const before = text.charAt(index - 1);
    const after = text.charAt(index + 1);
    return before === "$" || after === "$" || SPACE.test(before) || DIGIT.test(after) ? -1 : index;
  }
  return -1;
};

/** The pieces of a paragraph that are not text: its code spans and its formulas. */
interface Inline {
  readonly code: [number, number][];
  readonly math: [number, number][];
}

/**
 * The code spans and formulas of a paragraph, read from the start as the renderer reads them: a run
 * of backticks to the next run of as many, and a formula from a `$` to the `$` that ends it, whichever
 * starts first. Where each run closes is looked up by its length, a cursor for each going only
 * forward: one pass.
 */
const inlineSpans = (line: string): Inline => {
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
  const math: [number, number][] = [];
  for (let at = 0; at < line.length;) {
    if (line[at] === "$") {
      const end = formulaEnd(line, at);
      if (end !== -1) math.push([at, end + 1]);
      at = end === -1 ? at + 1 : end + 1;
      continue;
    }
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
    let close = list[cursor];
    while (close !== undefined && close < start + open) close = list[++cursor];
    cursors.set(open, cursor);
    if (close === undefined) {
      at += length;
      continue;
    }
    spans.push([start, close + open]);
    at = close + open;
  }
  return { code: spans, math };
};

/** A plain tag at the start of a line, such as `<z>` or `</z>`, which MDX reads on past. */
const PLAIN_TAG = /^<\/?[A-Za-z][A-Za-z0-9-]*>/;

/** The start of a list item or a quote, after up to three spaces. */
const BLOCK_START = /^ {0,3}(?:[-*+][ \t]|\d{1,9}[.)][ \t]|>)/;

/** The `>` that starts a quote's line, after up to three spaces, and one blank after it. */
const QUOTE = /^ {0,3}>[ \t]?/;

/**
 * A thematic break: three or more `-`, `*` or `_`, spaces between them allowed. The renderer ends a
 * paragraph there. It reads no setext headings: a line of `=` under text is more of the paragraph,
 * and a line of `-` under text is a break, not a heading.
 */
const THEMATIC_BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

/** The containers whose body the engine reads line by line as written, not as Markdown. */
const RAW_BODY = new Set(["files", "cards"]);

/** The line that closes a container. */
const CONTAINER_CLOSE = /^:{3,}[ \t]*$/;

/**
 * The Markdown of an MDX page with each container's opening line, and the body of a container the
 * engine reads as written (`:::files`, `:::cards`), as the engine reads them: an MDX page writes
 * the braces and angle brackets of `:::warning\{title="…"\}` escaped, so MDX reads them as text,
 * and the engine gets `:::warning{title="…"}`. Lines in code fences stay as written.
 */
export const directivesInMdx = (markdown: string): string => {
  if (!markdown.includes(":::")) return markdown;
  let fence: string | undefined;
  // How deep the lines are inside a container whose body is read as written; 0 outside one.
  let raw = 0;
  const lines = markdown.split("\n");
  // The lines as the engine reads them, to find where each container closes: an opening line that
  // is never closed is text to the engine, and the lines after it are Markdown, kept as written.
  const reads = lines.map((line) => line.replaceAll(/\\([{}<])/g, "$1"));
  return lines
    .map((line, index) => {
      const before = fence;
      fence = fenceAfter(line, fence);
      if (before !== undefined || fence !== undefined) return line;
      const read = reads[index]!;
      const written = matchDirective(read);
      const opening =
        written !== undefined && directiveEnd(reads, index) !== -1 ? written : undefined;
      if (raw > 0) {
        if (opening !== undefined) raw++;
        else if (CONTAINER_CLOSE.test(line)) raw--;
        return read;
      }
      if (opening === undefined) return line;
      if (RAW_BODY.has(opening.name)) raw = 1;
      return read;
    })
    .join("\n");
};

/** How many times `$$` is written in a text. */
const displayMarks = (text: string): number => text.split("$$").length - 1;

/** Positions, in order, put with the line they fall on, given where each line starts: one pass. */
const byLine = (positions: readonly number[], starts: readonly number[]): number[][] => {
  const out: number[][] = starts.map(() => []);
  let line = 0;
  for (const position of positions) {
    while ((starts[line + 1] ?? Infinity) <= position) line++;
    out[line]?.push(position);
  }
  return out;
};

/** A line that could start or end a code fence, at any depth: a formula's lines hold none. */
const FENCE_LIKE = /^\s*(?:`{3}|~{3})/;

/**
 * The lines of each formula written as a block, found as the renderer finds them outside code: a
 * line that is `$$ … $$`, or a line that is `$$` to the next such line, with something between (one
 * interrupts a paragraph, too). `lines` holds them; `unsure` the first line of one with a fence or
 * a container line inside, which the engine and MDX read apart from the renderer.
 */
const displayMathLines = (
  lines: readonly string[],
): { readonly lines: Set<number>; readonly unsure: Set<number>; readonly lostFrom: number } => {
  const found = new Set<number>();
  const unsure = new Set<number>();
  let fence: string | undefined;
  // Whether the lines since the last blank one hold a list item, a quote or an indented line, where
  // the renderer may read a `$$` as more of a paragraph inside a list item or a quote.
  let nested = false;
  // The last line of the formula read last: the lines up to it are read.
  let skipTo = -1;
  for (const [index, line] of lines.entries()) {
    if (index <= skipTo) continue;
    const before = fence;
    fence = fenceAfter(line, fence);
    const trimmed = line.trim();
    if (before !== undefined || fence !== undefined || trimmed === "") {
      nested = false;
      continue;
    }
    const single = trimmed.length > 4 && trimmed.startsWith("$$") && trimmed.endsWith("$$");
    if ((single || trimmed === "$$") && (nested || line !== line.trimStart())) {
      // From here on, which `$$` the renderer pairs with which is not known: the lines between
      // any two are left to the checks of the lines with `$$` on them.
      return { lines: found, unsure, lostFrom: index };
    }
    if (BLOCK_START.test(line) || QUOTE.test(line) || line !== line.trimStart()) nested = true;
    if (single) {
      if (trimmed.slice(2, -2).trim() !== "") found.add(index);
      continue;
    }
    if (trimmed !== "$$") continue;
    const end = lines.findIndex((text, next) => next > index && text.trim() === "$$");
    if (
      end === -1 ||
      lines
        .slice(index + 1, end)
        .join("\n")
        .trim() === ""
    )
      continue;
    const body = lines.slice(index + 1, end);
    if (body.some((text) => FENCE_LIKE.test(text) || text.trimStart().startsWith(":::"))) {
      unsure.add(index);
    }
    for (let k = index; k <= end; k++) found.add(k);
    skipTo = end;
    nested = false;
  }
  return { lines: found, unsure, lostFrom: lines.length };
};

/** The backtick runs of a line: where each starts, how long it is, and whether it is escaped. */
const tickRuns = (line: string): { at: number; length: number; escaped: boolean }[] => {
  const runs: { at: number; length: number; escaped: boolean }[] = [];
  for (let at = 0; at < line.length;) {
    const length = tickRun(line, at);
    if (length === 0) {
      at++;
      continue;
    }
    runs.push({ at, length, escaped: isEscaped(line, at) });
    at += length;
  }
  return runs;
};

/**
 * An included Markdown file, already expanded, as text an MDX page reads the same: a backslash
 * before each `{`, `}` and `<`, and each backtick that opens no code, outside code fences, code spans
 * and formulas. A formula (between dollar signs) holding a brace or an angle bracket, or a link
 * address in angle brackets beside such a character, cannot be kept the same, as a backslash would
 * change the formula or the address: that line is given back instead.
 */
export const plainInMdx = (markdown: string): string | NotPlainInMdx => {
  const lines = markdown.split("\n");
  const outs = lines.slice();
  // Each line's text outside code, for the checks below.
  const texts = lines.map(() => "");
  let fence: string | undefined;
  // The lines of the paragraph being read: a code span may run over several of them.
  let block: number[] = [];
  // In `flush`, `block`, the lines of what it gives back and what `byLine` puts with them hold one
  // entry for each line of the paragraph, in order: the `!` below are those entries.
  // The lines on which MDX would end a code span that runs onto them (see `flush`).
  const spanBreaks = new Set<number>();
  // The lines with a formula that holds a brace or an angle bracket, which MDX reads as code.
  const formulaCode = new Set<number>();
  // The lines where a backslash put in might fall inside a formula the renderer reads (see `flush`).
  const dollarRisk = new Set<number>();
  // Where the backtick runs inside formulas start, as `line:column` of the text given back.
  const formulaTicks = new Set<string>();
  // The same, as `line:column` of the file as written.
  const writtenTicks = new Set<string>();
  const { lines: mathLines, unsure: mathUnsure, lostFrom } = displayMathLines(lines);
  const flush = (): void => {
    if (block.length === 0) return;
    const joined = block.map((index) => lines[index]!).join("\n");
    let out = "";
    let text = "";
    let at = 0;
    const { code: spans, math } = inlineSpans(joined);
    // A line after the first that starts with `<` inside a code span: MDX reads the start of the
    // line as a tag, and unless it is a plain one (`<z>`) with text after it, the tag ends the
    // paragraph, and the span with it, or MDX stops at it (`<!--`, `<https://…>`). No backslash
    // can go inside code to stop it.
    let lineStart = 0;
    for (const [k, index] of block.entries()) {
      const line = lines[index]!;
      if (k > 0) {
        const lead = line.length - line.replace(QUOTE, "").replace(/^ {0,3}/, "").length;
        const first = lineStart + lead;
        const rest = joined.slice(first, lineStart + line.length);
        const tagLine = !PLAIN_TAG.test(rest) || rest.trimEnd().endsWith(">");
        if (
          joined[first] === "<" &&
          tagLine &&
          spans.some(([start, end]) => start < first && first < end)
        ) {
          spanBreaks.add(index);
        }
      }
      lineStart += line.length + 1;
    }
    // Where, in the paragraph, a backslash was put, a `$` that starts no formula stands, and a
    // formula holds a brace or an angle bracket; and where, in `out`, a formula's backticks start.
    const escapes: number[] = [];
    const dollars: number[] = [];
    const mathCode: number[] = [];
    const ticks: number[] = [];
    const written: number[] = [];
    let formula = 0;
    for (const [start, end] of [...spans, [joined.length, joined.length] as [number, number]]) {
      const piece = joined.slice(at, start);
      text += piece;
      for (let offset = 0; offset < piece.length; offset++) {
        const ch = piece.charAt(offset);
        const position = at + offset;
        while ((math[formula]?.[1] ?? Infinity) <= position) formula++;
        const escaped = isEscaped(piece, offset);
        if ((math[formula]?.[0] ?? Infinity) <= position) {
          // Inside a formula a backslash would change it, so nothing is escaped there: a brace
          // stops the build below, and a backtick stays bare unless MDX could pair it (see below).
          if (MDX_ONLY.includes(ch) && !escaped) mathCode.push(position);
          if (ch === "`" && piece[offset - 1] !== "`") {
            ticks.push(out.length);
            written.push(position);
          }
          out += ch;
          continue;
        }
        if (ch === "$" && !escaped) dollars.push(position);
        if (ESCAPED.includes(ch) && !escaped) {
          escapes.push(position);
          out += `\\${ch}`;
        } else {
          out += ch;
        }
      }
      out += joined.slice(start, end);
      // Code holds no text to check, only its line breaks, so the lines stay in step.
      text += joined.slice(start, end).replaceAll(/[^\n]/g, "");
      at = end;
    }
    const outLines = out.split("\n");
    const textLines = text.split("\n");
    const starts: number[] = [];
    const outStarts: number[] = [];
    let joinedAt = 0;
    let outAt = 0;
    for (const [k, index] of block.entries()) {
      outs[index] = outLines[k]!;
      texts[index] = textLines[k]!;
      starts.push(joinedAt);
      outStarts.push(outAt);
      joinedAt += lines[index]!.length + 1;
      outAt += outLines[k]!.length + 1;
    }
    const escapesBy = byLine(escapes, starts);
    const dollarsBy = byLine(dollars, starts);
    const mathBy = byLine(
      math.map(([start]) => start),
      starts,
    );
    const mathCodeBy = byLine(mathCode, starts);
    // The renderer reads a `$` inside a link, or a citation, apart from the rest of the paragraph,
    // so where one stands beside a `$`, the formulas and the code spans read here may not be its own:
    // a backslash anywhere in the paragraph could fall inside either.
    const linked = block.some(
      (index, k) => /[\]【]/.test(texts[index]!) && dollarsBy[k]!.length + mathBy[k]!.length > 0,
    );
    for (const [k, index] of block.entries()) {
      if (mathCodeBy[k]!.length > 0) formulaCode.add(index);
      const added = escapesBy[k]!;
      if (added.length === 0) continue;
      // A backslash between two dollar signs that start no formula here could still fall inside
      // one the renderer reads.
      const stray = dollarsBy[k]!;
      const first = stray[0] ?? Infinity;
      const last = stray.at(-1) ?? -Infinity;
      if (linked || added.some((e) => first < e && e < last)) dollarRisk.add(index);
    }
    for (const [k, positions] of byLine(ticks, outStarts).entries()) {
      for (const position of positions) {
        formulaTicks.add(`${block[k]!}:${position - outStarts[k]!}`);
      }
    }
    for (const [k, positions] of byLine(written, starts).entries()) {
      for (const position of positions) {
        writtenTicks.add(`${block[k]!}:${position - starts[k]!}`);
      }
    }
    block = [];
  };
  // The lines that read as a container once their escaped braces are taken as braces.
  const lookalikes = new Set<number>();
  // The lines of a `:::files` or `:::cards` body that hold an escaped character, which the engine
  // shows with its backslash and `directivesInMdx` cannot tell from the ones added here.
  const rawEscapes = new Set<number>();
  let raw = 0;
  // How many containers are open: a line of colons closes the innermost one.
  let open = 0;
  // The fence open inside a quote, if any.
  let quoteFence: string | undefined;
  for (const [index, line] of lines.entries()) {
    const before = fence;
    fence = fenceAfter(line, fence);
    const inCode = before !== undefined || fence !== undefined;
    const content = !inCode && QUOTE.test(line) ? line.replace(QUOTE, "") : undefined;
    const quoteBefore = quoteFence;
    quoteFence = content === undefined ? undefined : fenceAfter(content, quoteFence);
    if (!inCode && mathLines.has(index)) {
      // A formula written as a block stays as written: a backslash would change it.
      flush();
      for (let at = 0; at < line.length; at++) {
        if (MDX_ONLY.includes(line.charAt(at)) && !isEscaped(line, at)) formulaCode.add(index);
      }
      for (const run of tickRuns(line)) {
        formulaTicks.add(`${index}:${run.at}`);
        writtenTicks.add(`${index}:${run.at}`);
      }
      continue;
    }
    const first = lines[block[0] ?? -1];
    // A fence, a blank line and a heading end a paragraph; a heading is one of its own.
    if (
      inCode ||
      quoteBefore !== undefined ||
      quoteFence !== undefined ||
      line.trim() === "" ||
      content?.trim() === ""
    ) {
      flush();
      continue;
    }
    // An opening line the engine never sees closed is no container: it reads it as text.
    const written = matchDirective(line);
    const opening =
      written !== undefined && directiveEnd(lines, index) !== -1 ? written : undefined;
    if (raw > 0) {
      if (opening !== undefined) raw++;
      else if (CONTAINER_CLOSE.test(line)) raw--;
      else if (/\\[{}<]/.test(line)) rawEscapes.add(index);
    } else if (opening !== undefined && RAW_BODY.has(opening.name)) {
      raw = 1;
    }
    // Text written to look like a container with escaped braces (`:::tip\{x\}`) would be one in an
    // MDX page, where that is how a container is written. A container line with an escaped brace or angle
    // bracket is one of these, too: taking the backslash before a `{`, `}` or `<` out of it changes
    // neither its name, nor where its label and its braces end.
    if (/\\[{}<]/.test(line) && matchDirective(line.replaceAll(/\\([{}<])/g, "$1")) !== undefined) {
      lookalikes.add(index);
    }
    if (opening === undefined && open > 0 && CONTAINER_CLOSE.test(line)) {
      // The engine ends the container's body here, and a paragraph, and a code span, with it.
      flush();
      open--;
      continue;
    }
    if (opening !== undefined) {
      open++;
      // Every brace and angle bracket of the line escaped, so MDX reads it as text, and
      // `directivesInMdx` gives the engine the line as written. One already escaped could not be
      // told apart from those, so such a line stops the build (`lookalikes`).
      flush();
      outs[index] = line.replaceAll(/[{}<]/g, (ch) => `\\${ch}`);
    } else if (atxHeading(line) !== undefined) {
      flush();
      block = [index];
      flush();
    } else if (THEMATIC_BREAK.test(content ?? line)) {
      // A break ends the paragraph above it and is a block of its own.
      flush();
      block = [index];
      flush();
    } else if (
      first !== undefined &&
      QUOTE.test(first) &&
      content !== undefined &&
      !BLOCK_START.test(content) &&
      atxHeading(content) === undefined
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

  // MDX reads no formulas, so it can read a backtick in one as an end of a code span, with another
  // run of as many backticks in its paragraph, which runs on past a container's lines: the runs to
  // look for are those up to a blank line or a fence. An escaped run can still close a span, and the
  // rest of it open one: it counts as both lengths.
  // The file as written is looked at the same way: the check the build runs after this one reads it
  // without formulas, too. Any other run of as many backticks in the paragraph, before or after,
  // could pair with one in a formula when formulas are not read, so none may be there.
  const pairedTicks = new Set<number>();
  for (const [text, inFormula] of [
    [outs, formulaTicks],
    [lines, writtenTicks],
  ] as const) {
    let runs: { index: number; opens: number; length: number; formula: boolean }[] = [];
    const settle = (): void => {
      const counts = new Map<number, number>();
      const count = (length: number, by: number): void => {
        counts.set(length, (counts.get(length) ?? 0) + by);
      };
      for (const run of runs) {
        count(run.length, 1);
        if (run.opens > 0 && run.opens !== run.length) count(run.opens, 1);
      }
      for (const run of runs) {
        if (!run.formula || run.opens === 0) continue;
        // The run itself counts once at the length it opens with.
        // Counted above, at its length or at the length it opens with.
        if (counts.get(run.opens)! > 1) pairedTicks.add(run.index);
      }
      runs = [];
    };
    for (const [index, line] of text.entries()) {
      if (line.trim() === "" || fenceAfter(line, undefined) !== undefined) {
        settle();
        continue;
      }
      for (const run of tickRuns(line)) {
        runs.push({
          index,
          opens: run.escaped ? run.length - 1 : run.length,
          length: run.length,
          formula: inFormula.has(`${index}:${run.at}`),
        });
      }
    }
    settle();
  }

  let inDisplayMath = false;
  // From `lostFrom` on, any line between two with `$$` on them may be inside a formula.
  let lastMark = -1;
  for (const [index, line] of lines.entries()) if (line.includes("$$")) lastMark = index;
  let markSeen = false;
  for (const [index, line] of lines.entries()) {
    if (lookalikes.has(index)) {
      return {
        line: index + 1,
        reason:
          "a line reads as a container with escaped braces, which an MDX page would draw as a container; write the braces without backslashes, or put the line in code",
      };
    }
    if (spanBreaks.has(index)) {
      return {
        line: index + 1,
        reason:
          "a code span runs onto a line that starts with <, which an MDX page reads as a tag that ends the span; keep the code span on one line, or start the line with other text",
      };
    }
    if (rawEscapes.has(index)) {
      return {
        line: index + 1,
        reason:
          "a line of a :::files or :::cards list holds an escaped {, } or <, which that list shows with its backslash and an MDX page cannot; write it without the backslash",
      };
    }
    if (mathUnsure.has(index)) {
      return {
        line: index + 1,
        reason:
          "a formula written between $$ lines holds a code fence or a container line, which an MDX page reads " +
          "apart from the formula; take that line out of the formula, or move the formula into the .mdx page",
      };
    }
    if (formulaCode.has(index)) {
      return {
        line: index + 1,
        reason:
          "a formula holds {, } or <, which an MDX page reads as code, and a backslash would change the formula; " +
          "move the formula into the .mdx page and escape its braces there",
      };
    }
    if (pairedTicks.has(index)) {
      return {
        line: index + 1,
        reason:
          "a formula holds a backtick, and an MDX page, which reads no formulas, could take it and another run of as " +
          "many backticks in the same paragraph as the ends of a piece of code; put a blank line between the formula " +
          "and the other backticks, or move the formula into the .mdx page",
      };
    }
    const text = texts[index]!;
    // A line that is `$$` alone is read above as the renderer reads it, so it opens nothing here;
    // one elsewhere, as in a quote or a list item, opens what may be a formula, whose lines must
    // then stay as written, up to the next `$$`.
    const opensMath = displayMarks(text) % 2 === 1 && (inDisplayMath || line.trim() !== "$$");
    const touched = outs[index] !== line;
    const between = index >= lostFrom && markSeen && index < lastMark;
    if (index >= lostFrom && line.includes("$$")) markSeen = true;
    if (touched && (inDisplayMath || opensMath || between || text.includes("$$"))) {
      return {
        line: index + 1,
        reason:
          "a formula written with $$ shares a line with {, }, < or a backtick that must get a backslash for an MDX page, " +
          "which could change the formula; write the formula between two lines that hold only $$, after a blank line, " +
          "or move it into the .mdx page",
      };
    }
    if (touched && dollarRisk.has(index)) {
      return {
        line: index + 1,
        reason:
          "a dollar sign is on a line with {, }, < or a backtick that must get a backslash for an MDX page, and the " +
          "backslash could fall inside a formula; write \\$ for each dollar sign that does not start or end a formula, " +
          "or move the formula into the .mdx page",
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
