// What a documentation page may hold beyond plain Markdown, found before the Markdown renderer sees
// the text. Everything here is pure: a function from the source of a page to the Markdown the
// renderer takes, with each richer block replaced by a small fence that the renderer's code slot
// recognizes, and the table of those blocks. The syntax is written so that a file read on GitHub
// still reads well: fences, GitHub's own `> [!NOTE]` alerts, and `:::name` containers, which show
// there as plain lines.

import { headingMarks, headingsOf, type DocHeading } from "./headings";
import { parseFileTree, type FileNode } from "./structure";

/** The language of the fence that stands where a block was; its body is the block's number. */
export const SLOT_LANGUAGE = "docsslot";

/** What ends the address of an image that is inside a link, so the renderer does not zoom it. */
export const LINKED_IMAGE = "#docs-engine-linked-image";

// The few things the line scanners below ask of a character. `SPACE` is a regular expression's `\s`,
// tried on one character, so the scanners agree with the expressions they replaced.
const SPACE = /\s/;
const LINE_BREAK = /[\n\r\u2028\u2029]/;
const isSpace = (ch: string | undefined): boolean => ch !== undefined && SPACE.test(ch);
const skipBlanks = (text: string, from: number): number => {
  let at = from;
  while (text[at] === " " || text[at] === "\t") at++;
  return at;
};

/**
 * An image inside a link, `[![alt](src)](href)`, gets `LINKED_IMAGE` after its address. Read with one
 * pass over the line, not with one regular expression: where an opening `[![` has no `]` after it,
 * or its address runs on, every later opening would read the same text again. So each place the
 * scan looks for, the next `]`, the end of an address and the end of a title, is found once and kept
 * for as long as the openings after it still reach it.
 */
export const markLinkedImages = (line: string): string => {
  let out = "";
  let copied = 0;
  let from = 0;
  let close = -1;
  let stop = -1;
  let titled = -1;
  let titleEnd = -1;
  for (;;) {
    const open = line.indexOf("[![", from);
    if (open === -1) break;
    from = open + 1;
    // The alt text runs to the first `]`, which the `(` of the address must follow.
    if (close < open + 3) close = line.indexOf("]", open + 3);
    if (close === -1) break;
    if (line[close + 1] !== "(") continue;
    const start = close + 2;
    // The address ends at a `)`, a space or a `#`.
    if (stop < start) {
      stop = start;
      while (
        stop < line.length &&
        line[stop] !== ")" &&
        line[stop] !== "#" &&
        !isSpace(line[stop])
      ) {
        stop++;
      }
    }
    if (stop === start) continue;
    let after = stop;
    if (line[stop] !== ")") {
      // An address that a space ends may be followed by a title: a quoted text.
      if (!isSpace(line[stop])) continue;
      if (titled !== stop) {
        titled = stop;
        let quote = stop;
        while (isSpace(line[quote])) quote++;
        titleEnd = line[quote] === '"' ? line.indexOf('"', quote + 1) : -1;
      }
      if (titleEnd === -1) continue;
      after = titleEnd + 1;
    }
    if (!line.startsWith(")](", after)) continue;
    const alt = line.slice(open + 3, close);
    out += `${line.slice(copied, open)}[![${alt}](${line.slice(start, stop)}${LINKED_IMAGE}${line.slice(stop, after)})](`;
    copied = from = after + 3;
  }
  return out + line.slice(copied);
};

/** A fenced code block, with what its info string asked for. */
export interface CodeSpec {
  readonly lang: string;
  readonly code: string;
  readonly title?: string;
  /** The name of the tab the block is in, when consecutive blocks name one each. */
  readonly tab?: string;
  /** 1-based lines to mark, from `{1,3-5}` and from `[!code highlight]` comments. */
  readonly lines: readonly number[];
  readonly lineNumbers: boolean;
  readonly diff: boolean;
  readonly wrap: boolean;
  /** The number of the first line, from `lineNumbers=4`, which also shows the numbers. */
  readonly startLine?: number;
  /** `noCopy`: the block has no button that copies it. */
  readonly noCopy?: boolean;
  /**
   * `tab-group="id"` on the first block of a set of tabs: the name of the group whose choice they
   * share and keep, in place of the names of the tabs.
   */
  readonly group?: string;
}

export type Block =
  | { readonly kind: "code"; readonly spec: CodeSpec }
  | { readonly kind: "codegroup"; readonly items: readonly CodeSpec[] }
  /** A Markdown fence marked `example`: shown as what it renders to and as the Markdown itself. */
  | { readonly kind: "example"; readonly code: string }
  /** A `math` fence: a formula as a block, written the way Fumadocs writes one. */
  | { readonly kind: "math"; readonly code: string }
  /** A `files` fence: the tree it draws with box-drawing marks, as a file tree. */
  | { readonly kind: "files"; readonly nodes: readonly FileNode[] }
  | {
      readonly kind: "directive";
      readonly name: string;
      readonly attrs: Readonly<Record<string, string>>;
      /** The Markdown between the container's opening and closing lines. */
      readonly body: string;
    };

export interface Prepared {
  /** The page's Markdown with every block replaced by a slot fence. */
  readonly markdown: string;
  readonly blocks: readonly Block[];
}

/** The info string of a Markdown fence that is an example: `md example`, also `markdown example`. */
const EXAMPLE_INFO = /^(?:md|markdown)[ \t]+(?:\S+[ \t]+)*example(?:[ \t]|$)/;

const DIRECTIVE_CLOSE = /^:{3,}[ \t]*$/;

/**
 * The opening line of a fence: up to three spaces, three or more backticks or tildes, spaces or
 * tabs, and the rest of the line, which holds no line break. Read left to right by hand, not by
 * one regular expression, because the blanks before the rest and the rest itself both match a tab.
 */
export const matchFence = (
  line: string,
): { indent: string; marks: string; info: string } | undefined => {
  let indent = 0;
  while (indent < 3 && line[indent] === " ") indent++;
  const mark = line[indent];
  if (mark !== "`" && mark !== "~") return undefined;
  let end = indent + 1;
  while (line[end] === mark) end++;
  const rest = line.slice(end);
  if (end - indent < 3 || LINE_BREAK.test(rest)) return undefined;
  return {
    indent: line.slice(0, indent),
    marks: line.slice(indent, end),
    info: rest.slice(skipBlanks(rest, 0)),
  };
};

/** A character of a container's name: `a-z`, `0-9` or a hyphen. */
const isNameCode = (code: number): boolean =>
  (code >= 97 && code <= 122) || (code >= 48 && code <= 57) || code === 45;

/**
 * The opening line of a container: three or more colons, a name of lower-case letters, digits and
 * hyphens that starts with a letter, an optional `{…}` list, and nothing else but blanks. `attrs`
 * is what is inside the braces, or undefined when there are none. Read by hand for the same reason
 * as `matchFence`: the blanks before the braces and the blanks after them sit side by side.
 */
export const matchDirective = (
  line: string,
): { name: string; attrs: string | undefined; label?: string } | undefined => {
  let at = 0;
  while (line[at] === ":") at++;
  if (at < 3) return undefined;
  at = skipBlanks(line, at);
  const first = line.charCodeAt(at);
  if (!(first >= 97 && first <= 122)) return undefined;
  const nameStart = at++;
  while (isNameCode(line.charCodeAt(at))) at++;
  const name = line.slice(nameStart, at);
  // A label in brackets right after the name, as remark-directive reads one: `:::tip[Read this]`.
  // Brackets inside it nest; a `\` keeps the character after it from counting.
  let label: string | undefined;
  if (line[at] === "[") {
    let depth = 0;
    let end = at;
    for (; end < line.length; end++) {
      const ch = line[end];
      if (ch === "\\") end++;
      else if (ch === "[") depth++;
      else if (ch === "]" && --depth === 0) break;
    }
    if (end >= line.length) return undefined;
    label = line.slice(at + 1, end).trim();
    at = end + 1;
  }
  at = skipBlanks(line, at);
  let attrs: string | undefined;
  if (line[at] === "{") {
    const close = line.indexOf("}", at + 1);
    if (close === -1) return undefined;
    attrs = line.slice(at + 1, close);
    at = skipBlanks(line, close + 1);
  }
  if (at !== line.length) return undefined;
  return label === undefined ? { name, attrs } : { name, attrs, label };
};

const ALERT_KINDS = ["note", "tip", "important", "warning", "caution"];

/** Whether `text` has `word`, in lower case, at `at`, in any mix of the ASCII cases. */
const hasWordAt = (text: string, at: number, word: string): boolean => {
  for (let index = 0; index < word.length; index++) {
    let code = text.charCodeAt(at + index);
    if (code >= 65 && code <= 90) code += 32;
    if (code !== word.charCodeAt(index)) return false;
  }
  return true;
};

/**
 * The first line of a GitHub alert, `> [!NOTE] text`: the kind as it was written, in any case, and
 * the text after it, which holds no line break. Read by hand, as `matchFence` is.
 */
export const matchAlert = (line: string): { kind: string; text: string } | undefined => {
  if (line[0] !== ">") return undefined;
  const at = skipBlanks(line, 1);
  if (line[at] !== "[" || line[at + 1] !== "!") return undefined;
  const kind = ALERT_KINDS.find(
    (name) => hasWordAt(line, at + 2, name) && line[at + 2 + name.length] === "]",
  );
  if (kind === undefined) return undefined;
  const rest = line.slice(at + 3 + kind.length);
  if (LINE_BREAK.test(rest)) return undefined;
  return { kind: line.slice(at + 2, at + 2 + kind.length), text: rest.slice(skipBlanks(rest, 0)) };
};

/** The container a GitHub alert becomes: the five kinds GitHub has, in the names this site uses. */
const ALERT_NAMES: Readonly<Record<string, string>> = {
  note: "note",
  tip: "tip",
  important: "important",
  warning: "warning",
  caution: "danger",
};

/** The pairs of a `{…}` list: `title="A b"`, `group=os`, and a bare word as a flag. */
export const parseAttributes = (text: string | undefined): Record<string, string> => {
  const attrs: Record<string, string> = {};
  for (const match of (text ?? "").matchAll(/([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|(\S+)))?/g)) {
    attrs[match[1] ?? ""] = match[2] ?? match[3] ?? match[4] ?? "true";
  }
  return attrs;
};

/** The numbers a `1,3-5` list names. A range may run backwards, and an entry that is none is dropped. */
const parseLineList = (text: string): number[] => {
  const lines: number[] = [];
  for (const part of text.split(",")) {
    const [from, to] = part.split("-").map((value) => Number.parseInt(value.trim(), 10));
    if (from === undefined || Number.isNaN(from)) continue;
    const other = to === undefined || Number.isNaN(to) ? from : to;
    for (let line = Math.min(from, other); line <= Math.max(from, other); line++) lines.push(line);
  }
  return lines;
};

// The notations of Fumadocs' code blocks (Shiki's notation transformers, with their `v3` way of
// counting lines), read from comments: `// [!code highlight]`, `# [!code ++]`, `/* [!code --] */`,
// `<!-- [!code focus] -->`, each with an optional number of lines, `[!code highlight:3]`.
const OPENER = String.raw`[ \t]*(?:\/\/|#|--|\/\*|<!--)`;
const NOTATION = String.raw`[ \t]*\[!code[ \t]+(highlight|focus|\+\+|--)(?::(\d+))?\][ \t]*`;
// A comment that holds only the notation, after code on a line or alone on it.
const MARKER = new RegExp(String.raw`${OPENER}${NOTATION}(?:\*\/|-->)?[ \t]*$`);
// A comment with words of its own that is the whole line: the words stay.
const OWN_LINE = new RegExp(String.raw`^(${OPENER}.*?)${NOTATION}(\*\/|-->)?[ \t]*$`);
// `[\!code highlight]` shows the notation itself, as Fumadocs' docs write it.
const ESCAPED = /\[\\!code /g;

const sign = (kind: string | undefined) => (kind === "++" ? "+" : kind === "--" ? "-" : " ");

/**
 * The code without its notation comments, the lines they marked, and whether it became a diff. A
 * line marked `++` or `--` is a line added or removed, so the block is drawn as a diff, in which
 * every line starts with `+`, `-` or a space. `focus` is drawn as a highlight. A notation with a
 * number marks that many lines: from its own line when it follows code there, and from the next
 * line when its comment is the whole line.
 */
export const readMarkers = (code: string): { code: string; lines: number[]; diff: boolean } => {
  const lines: number[] = [];
  const kinds: string[] = [];
  const kept: string[] = [];
  /** The notations still marking lines: each one's kind, and how many more lines it marks. */
  let open: (readonly [string, number])[] = [];
  for (const line of code.split("\n")) {
    const match = MARKER.exec(line);
    const own = match === null ? OWN_LINE.exec(line) : null;
    const found = match ?? own;
    const marks =
      found === null ? [] : [[found[own ? 2 : 1] ?? "", Number(found[own ? 3 : 2] ?? 1)] as const];
    const before = match === null ? line : line.slice(0, match.index);
    if (own !== null || (match !== null && before.trim() === "")) {
      // A comment that is the whole line marks the lines after it.
      open.push(...marks);
      if (own !== null) {
        kept.push(`${own[1]}${own[4] === undefined ? "" : ` ${own[4]}`}`);
        kinds.push("");
      }
      continue;
    }
    kept.push(before);
    const all = [...open, ...marks];
    kinds.push(all.find(([kind]) => kind === "++" || kind === "--")?.[0] ?? "");
    if (all.some(([kind]) => kind === "highlight" || kind === "focus")) lines.push(kept.length);
    open = all.map(([kind, left]) => [kind, left - 1] as const).filter(([, left]) => left > 0);
  }
  const text = kept.map((line) => line.replace(ESCAPED, "[!code "));
  if (!kinds.some((kind) => kind === "++" || kind === "--")) {
    return { code: text.join("\n"), lines, diff: false };
  }
  return {
    code: text.map((line, index) => `${sign(kinds[index])}${line}`).join("\n"),
    lines: [],
    diff: true,
  };
};

/** One part of an info string: `key="value"` (or in single quotes), a `{1,3-5}` list, or a word. */
export type InfoPart =
  | { readonly kind: "pair"; readonly key: string; readonly text: string }
  | { readonly kind: "lines" | "word"; readonly text: string };

const isWordCode = (code: number): boolean =>
  (code >= 48 && code <= 57) ||
  (code >= 65 && code <= 90) ||
  (code >= 97 && code <= 122) ||
  code === 95 ||
  code === 45;

/**
 * The parts of an info string, read from left to right, each where the one before it ended. At a
 * word character a `key="value"` pair is tried first, then a `{…}` list at a `{`, and what is
 * left up to the next space is a word. Done by hand so that a long run of one character costs a
 * single pass: a quote with no match after it means no later quote of its kind has one either.
 */
export const infoParts = (info: string): InfoPart[] => {
  const parts: InfoPart[] = [];
  let at = 0;
  while (at < info.length) {
    if (isSpace(info[at])) {
      at++;
      continue;
    }
    let keyEnd = at;
    while (isWordCode(info.charCodeAt(keyEnd))) keyEnd++;
    const quote = info[keyEnd + 1];
    if (keyEnd > at && info[keyEnd] === "=" && (quote === '"' || quote === "'")) {
      const close = info.indexOf(quote, keyEnd + 2);
      if (close !== -1) {
        parts.push({
          kind: "pair",
          key: info.slice(at, keyEnd),
          text: info.slice(keyEnd + 2, close),
        });
        at = close + 1;
        continue;
      }
    }
    if (info[at] === "{") {
      // Digits, commas, spaces and hyphens, then the closing brace.
      let end = at + 1;
      while (/[\d,\s-]/.test(info[end] ?? "")) end++;
      if (info[end] === "}") {
        parts.push({ kind: "lines", text: info.slice(at + 1, end) });
        at = end + 1;
        continue;
      }
    }
    let end = at;
    while (end < info.length && !isSpace(info[end])) end++;
    parts.push({ kind: "word", text: info.slice(at, end) });
    at = end;
  }
  return parts;
};

/** What the line after the opening backticks says: the language, then words and `key="value"`. */
export const parseInfo = (info: string): Omit<CodeSpec, "code"> => {
  let lang = "";
  let title: string | undefined;
  let tab: string | undefined;
  let lines: number[] = [];
  let lineNumbers = false;
  let diff = false;
  let wrap = false;
  let startLine: number | undefined;
  let noCopy = false;
  let group: string | undefined;
  let isFirst = true;
  for (const part of infoParts(info)) {
    if (part.kind === "pair") {
      if (part.key === "title") title = part.text;
      else if (part.key === "tab") tab = part.text;
      else if (part.key === "tab-group") group = part.text;
      else if (isLineNumbers(part.key)) startLine = firstLine(part.text) ?? startLine;
    } else if (part.kind === "lines") {
      lines = [...lines, ...parseLineList(part.text)];
    } else {
      const word = part.text;
      const equals = word.indexOf("=");
      if (isFirst) lang = word;
      else if (isLineNumbers(word)) lineNumbers = true;
      else if (equals !== -1 && isLineNumbers(word.slice(0, equals))) {
        startLine = firstLine(word.slice(equals + 1)) ?? startLine;
      } else if (word === "diff") diff = true;
      else if (word === "wrap") wrap = true;
      else if (word === "noCopy") noCopy = true;
    }
    isFirst = false;
  }
  return {
    lang,
    title,
    tab,
    lines,
    lineNumbers: lineNumbers || startLine !== undefined,
    diff,
    wrap,
    ...(startLine === undefined ? {} : { startLine }),
    ...(noCopy ? { noCopy } : {}),
    ...(group === undefined ? {} : { group }),
  };
};

const isLineNumbers = (word: string): boolean =>
  word === "showLineNumbers" || word === "lineNumbers";

/** The number in `lineNumbers=4`: a whole number of at least 1, or undefined for anything else. */
const firstLine = (text: string): number | undefined => {
  const value = /^\d{1,9}$/.test(text) ? Number(text) : 0;
  return value >= 1 ? value : undefined;
};

/** The managers an `npm` fence is shown in, as Fumadocs' remark-npm shows it. */
export const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"] as const;
type PackageManager = (typeof PACKAGE_MANAGERS)[number];

/** One line of an `npm` fence in another manager. A line that is not an npm command stays. */
export const convertCommand = (line: string, to: PackageManager): string => {
  const words = line.trim().split(/\s+/);
  const [tool, verb, ...rest] = words;
  if (to === "npm") return line;
  if (tool === "npx") {
    return [{ pnpm: "pnpm dlx", yarn: "yarn dlx", bun: "bunx" }[to], ...words.slice(1)].join(" ");
  }
  if (tool !== "npm" || verb === undefined) return line;
  if (verb === "install" || verb === "i" || verb === "add") {
    const flags = rest.map((word) => (to === "bun" && word === "-D" ? "-d" : word));
    return rest.length === 0 ? `${to} install` : `${to} add ${flags.join(" ")}`;
  }
  if (verb === "uninstall" || verb === "remove" || verb === "rm") {
    return `${to} remove ${rest.join(" ")}`.trim();
  }
  return [to, verb, ...rest].join(" ");
};

/**
 * The npm command a `package-install` fence stands for, as Fumadocs' remark-npm reads one: the names
 * of packages become `npm install` and them, and a command that starts with `npm` or `npx` stays.
 */
export const packageInstall = (body: string): string =>
  body
    .split("\n")
    .map((line) => {
      const first = line.trim().split(/\s/, 1)[0] ?? "";
      // A blank line and a `#` comment stay; `npm-run-all` is a package, `npm` and `npx` a command.
      if (first === "" || first.startsWith("#") || first === "npm" || first === "npx") return line;
      return `npm install ${line.trim()}`;
    })
    .join("\n");

const isBlank = (line: string) => line.trim() === "";

/** The index of the line that closes the fence opened at `start`, or the end of the text. */
export const fenceEnd = (lines: readonly string[], start: number, marks: string): number => {
  const mark = marks.startsWith("`") ? "`" : "~";
  for (let index = start + 1; index < lines.length; index++) {
    if (closesFence(lines[index] ?? "", mark, marks.length)) return index;
  }
  return lines.length;
};

/**
 * Whether a line closes a fence: up to three spaces, `count` or more of `mark`, and nothing but
 * blanks after them. Read by hand, as `matchFence` is, so a long line costs a single pass.
 */
export const closesFence = (line: string, mark: string, count: number): boolean => {
  let at = 0;
  while (at < 3 && line[at] === " ") at++;
  const first = at;
  while (line[at] === mark) at++;
  return at - first >= count && skipBlanks(line, at) === line.length;
};

/**
 * The index of the line that closes the container opened at `start`, or -1. Containers may nest
 * with the same number of colons: a bare line of colons closes the innermost one open. A line in
 * a code fence is never an opening or a closing.
 */
export const directiveEnd = (lines: readonly string[], start: number): number => {
  let depth = 0;
  for (let index = start; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const fence = matchFence(line);
    if (fence !== undefined) {
      index = fenceEnd(lines, index, fence.marks);
    } else if (matchDirective(line) !== undefined) {
      depth++;
    } else if (DIRECTIVE_CLOSE.test(line) && --depth === 0) {
      return index;
    }
  }
  return -1;
};

/** The body of a fence with the indent of its opening line taken off each line that has it. */
const dedent = (lines: readonly string[], indent: number): string =>
  lines
    .map((line) => line.slice(Math.min(indent, line.length - line.trimStart().length)))
    .join("\n");

/**
 * What marks the end of a heading's text and holds its anchor, between two of these: invisible, so
 * a heading that keeps it by mistake still reads the same.
 */
export const ANCHOR_MARK = "\u2063";

/**
 * Where the end of a heading's line starts that the anchor takes the place of: the blanks the line
 * ends with and, when blanks and then `#` precede them, that closing run of `#` and the blanks
 * before it (`## Title ##`). Found from the end of the line, in one pass.
 */
export const headingTailStart = (line: string): number => {
  let blanks = line.length;
  while (blanks > 0 && isSpace(line[blanks - 1])) blanks--;
  let hashes = blanks;
  while (hashes > 0 && line[hashes - 1] === "#") hashes--;
  if (hashes === blanks || hashes === 0 || !isSpace(line[hashes - 1])) return blanks;
  let start = hashes - 1;
  while (start > 0 && isSpace(line[start - 1])) start--;
  return start;
};

/**
 * Writes the anchor `headingsOf` gives each heading at the end of its line. The renderer numbers the
 * headings of each of its instances on its own, and a step, a tab or a callout is an instance of
 * its own, so two of them that need the same anchor, as every Chinese heading does, would share it
 * and later headings would drift off the numbers the table of contents and the links hold.
 */
const anchored = (source: string): string => {
  const lines = source.split("\n");
  for (const heading of headingsOf(source)) {
    const line = lines[heading.line] ?? "";
    if (line.includes(ANCHOR_MARK)) continue;
    lines[heading.line] = anchoredHeading(line, heading);
  }
  return lines.join("\n");
};

/**
 * A heading's line as the renderer gets it: its text without the marks Fumadocs reads at its end
 * (`[#id]`, `[!toc]`, `[toc]`), then its anchor. A heading only the table of contents shows (`[toc]`)
 * is an empty line: a component of the page draws it.
 */
export const anchoredHeading = (line: string, heading: DocHeading): string =>
  heading.toc === "only" ? "" : `${line.slice(0, headingTextEnd(line))} ${anchorMark(heading.id)}`;

/**
 * The anchor written at the end of a heading, between two `ANCHOR_MARK`s, with a backslash before
 * each ASCII punctuation character but `-`, `.` and `:`, which mean nothing inside a line: so
 * Markdown and MDX read none of it (`a-_b_-c` is no emphasis), and the renderer shows the anchor
 * exactly as `headingsOf` made it.
 */
export const anchorMark = (id: string): string => {
  let escaped = "";
  for (const ch of id) escaped += /^[!-,/;-@[-`{-~]$/.test(ch) ? `\\${ch}` : ch;
  return `${ANCHOR_MARK}${escaped}${ANCHOR_MARK}`;
};

/**
 * Where the text of a heading's line ends: before the closing `#`s, the blanks at the end, and the
 * marks Fumadocs reads at the end of a heading, which the anchor takes the place of.
 */
export const headingTextEnd = (line: string): number => {
  const head = line.slice(0, headingTailStart(line));
  // The text starts after the up to three spaces, the `#`s and the blanks that follow them.
  let start = 0;
  while (start < 3 && head[start] === " ") start++;
  while (head[start] === "#") start++;
  while (isSpace(head[start])) start++;
  return start + headingMarks(head.slice(start)).end;
};

/** Finds the blocks of a page and swaps each for a slot fence. */
export const prepare = (source: string): Prepared => {
  // Steps written as headings become the `:::steps` they stand for (Fumadocs' Remark Steps).
  const lines = anchored(source).split("\n");
  const out: string[] = [];
  const blocks: Block[] = [];
  // Where the last code block that names a tab is, so that the next one that does joins it.
  let tabbed: { block: number; outLength: number } | undefined;

  // A slot inside a list item keeps the item's indent, so the list goes on around it; one at the
  // margin gets blank lines on both sides.
  const place = (block: Block, indent = ""): void => {
    if (indent === "") out.push("");
    out.push(`${indent}\`\`\`${SLOT_LANGUAGE}`, `${indent}${blocks.length}`, `${indent}\`\`\``);
    if (indent === "") out.push("");
    blocks.push(block);
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const fence = matchFence(line);
    if (fence !== undefined) {
      const indent = fence.indent;
      const end = fenceEnd(lines, index, fence.marks);
      const info = parseInfo(fence.info);
      const body = dedent(lines.slice(index + 1, end), indent.length);
      index = end;
      // A word inside a quoted value, as in `title="an example"`, is not the flag.
      if (EXAMPLE_INFO.test(fence.info.trim().replace(/"[^"]*"|'[^']*'/g, '""'))) {
        place({ kind: "example", code: body }, indent);
        tabbed = undefined;
        continue;
      }
      if (info.lang === "math") {
        place({ kind: "math", code: body }, indent);
        tabbed = undefined;
        continue;
      }
      // A `files` fence that names nothing stays the empty code block it is.
      const tree = info.lang === "files" ? parseFileTree(body) : [];
      if (tree.length > 0) {
        place({ kind: "files", nodes: tree }, indent);
        tabbed = undefined;
        continue;
      }
      if (info.lang === "npm" || info.lang === "package-install") {
        const { tab: _tab, ...base } = info;
        const commands = info.lang === "npm" ? body : packageInstall(body);
        place(
          {
            kind: "codegroup",
            items: PACKAGE_MANAGERS.map((manager) => ({
              ...base,
              lang: "bash",
              tab: manager,
              code: commands
                .split("\n")
                .map((command) => convertCommand(command, manager))
                .join("\n"),
            })),
          },
          indent,
        );
        tabbed = undefined;
        continue;
      }
      const marked = readMarkers(body);
      const spec: CodeSpec = {
        ...info,
        code: marked.code,
        lines: [...info.lines, ...marked.lines],
        diff: info.diff || marked.diff,
      };
      const previous = tabbed === undefined ? undefined : blocks[tabbed.block];
      if (
        spec.tab !== undefined &&
        tabbed !== undefined &&
        previous !== undefined &&
        out.slice(tabbed.outLength).every(isBlank)
      ) {
        const earlier = previous.kind === "codegroup" ? previous.items : [];
        blocks[tabbed.block] = {
          kind: "codegroup",
          items: previous.kind === "code" ? [previous.spec, spec] : [...earlier, spec],
        };
        continue;
      }
      place({ kind: "code", spec }, indent);
      tabbed =
        spec.tab === undefined ? undefined : { block: blocks.length - 1, outLength: out.length };
      continue;
    }
    const opening = matchDirective(line);
    const end = opening === undefined ? -1 : directiveEnd(lines, index);
    if (opening !== undefined && end !== -1) {
      place({
        kind: "directive",
        name: opening.name,
        // A label names the container as `title` does: `:::tip[Read this]`, `:::tab[macOS]`.
        attrs: {
          ...(opening.label === undefined || opening.label === "" ? {} : { title: opening.label }),
          ...parseAttributes(opening.attrs),
        },
        body: lines.slice(index + 1, end).join("\n"),
      });
      tabbed = undefined;
      index = end;
      continue;
    }
    const alert = matchAlert(line);
    if (alert !== undefined) {
      const quoted = alert.text === "" ? [] : [alert.text];
      let last = index;
      while (lines[last + 1]?.startsWith(">") === true) {
        last++;
        quoted.push((lines[last] ?? "").replace(/^>[ \t]?/, ""));
      }
      place({
        kind: "directive",
        name: ALERT_NAMES[alert.kind.toLowerCase()] ?? "note",
        attrs: {},
        body: quoted.join("\n"),
      });
      tabbed = undefined;
      index = last;
      continue;
    }
    out.push(markLinkedImages(line));
  }
  return { markdown: out.join("\n"), blocks };
};
