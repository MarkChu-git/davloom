import { headingsOf } from "./headings";

// The frontmatter of a page: a block of `key: value` lines between two `---` lines at the very top,
// as Fumadocs pages (and most Markdown sites) start. This engine reads the plain values of its top
// level, which is what a page's `title` and `description` are; a list, a map or a value on more
// than one line is left out. Read by hand, one line at a time.

/** The values of a page's frontmatter, by key: those that are one line of text. */
export type Frontmatter = Readonly<Record<string, string>>;

/** A page split into its frontmatter and the rest. */
export interface SplitFrontmatter {
  readonly data: Frontmatter;
  /** How many lines the block takes, its two `---` lines included; 0 when the page has none. */
  readonly lines: number;
  /** The page after the block. */
  readonly body: string;
}

const isFence = (line: string | undefined): boolean =>
  line !== undefined && line.trimEnd() === "---";

/** A value as YAML writes a line of text: in double quotes, in single quotes, or bare. */
const scalar = (text: string): string | undefined => {
  const value = text.trim();
  if (value === "") return undefined;
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.length > 1 && value.endsWith(quote)) {
    const inner = value.slice(1, -1);
    return quote === "'" ? inner.replaceAll("''", "'") : inner.replaceAll('\\"', '"');
  }
  // A block (`|`, `>`), a list (`[`), a map (`{`), an anchor or an alias is no line of text.
  if ("|>[{&*!".includes(value[0] ?? "")) return undefined;
  // A comment after the value ends it.
  const comment = value.indexOf(" #");
  return (comment === -1 ? value : value.slice(0, comment)).trimEnd();
};

/** Splits a page into its frontmatter, if it starts with one, and the rest. */
export const splitFrontmatter = (source: string): SplitFrontmatter => {
  const lines = source.split("\n");
  if (!isFence(lines[0])) return { data: {}, lines: 0, body: source };
  let close = 1;
  while (close < lines.length && !isFence(lines[close])) close++;
  if (close === lines.length) return { data: {}, lines: 0, body: source };
  const data: Record<string, string> = {};
  for (const line of lines.slice(1, close)) {
    // A key at the start of the line: an indented line belongs to the key above it.
    if (line === "" || line[0] === " " || line[0] === "\t" || line[0] === "#") continue;
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const value = scalar(line.slice(colon + 1));
    if (value !== undefined) data[line.slice(0, colon).trim()] = value;
  }
  return { data, lines: close + 1, body: lines.slice(close + 1).join("\n") };
};

/**
 * Whether Markdown has a level 1 heading (`# Title`) outside code fences, read by the rule every
 * other reader of headings uses (`headingsOf`), so a longer fence holding a shorter one stays open.
 */
const hasTitle = (markdown: string): boolean =>
  headingsOf(markdown).some((heading) => heading.level === 1);

/**
 * A value of the frontmatter as Markdown that shows it as it is written: each character that
 * Markdown or MDX would read (`<Tabs>`, `{x}`, `*`) escaped with a backslash.
 */
export const escapeMarkdownText = (text: string): string => {
  let out = "";
  // One UTF-16 unit at a time: every character escaped is ASCII, and the rest are copied as they are.
  for (let at = 0; at < text.length; at++) {
    const ch = text.charAt(at);
    const startsBlock = at === 0 && LINE_START_ACTIVE.includes(ch);
    out += startsBlock || INLINE_ACTIVE.includes(ch) ? `\\${ch}` : ch;
  }
  // A number and a dot or a parenthesis at the start would make a list.
  let digits = 0;
  while ("0123456789".includes(text[digits] ?? "_")) digits++;
  const after = text[digits];
  if (digits > 0 && (after === "." || after === ")")) {
    return `${text.slice(0, digits)}\\${out.slice(digits)}`;
  }
  return out;
};

/**
 * Characters Markdown or MDX read anywhere in a line, and `#`, `$` and `~`: a run of `#` at the end
 * of a heading closes it (`Issue #`), dollar signs make a formula and tildes a strikethrough.
 */
const INLINE_ACTIVE = "\\`*_{}[]<>&#$~";
/** Characters that start a block when they open a line: a list, a heading, a quote, a table. */
const LINE_START_ACTIVE = "-+#>=|~";

/**
 * A page with its frontmatter written as Markdown, as Fumadocs draws a page's header: the `title`
 * as its `# heading` and the `description` as the paragraph under it. A page that has a `# heading`
 * of its own keeps it as its header, and its frontmatter only stays out of the text. The block
 * keeps its number of lines, so every line after it stays where it was in the file. A page with no
 * frontmatter is returned as it is.
 */
export const withFrontmatter = (source: string): string => {
  const { data, lines, body } = splitFrontmatter(source);
  if (lines === 0) return source;
  const title = data["title"];
  const description = data["description"];
  const header = hasTitle(body)
    ? []
    : [
        ...(title === undefined ? [] : [`# ${escapeMarkdownText(title)}`, ""]),
        ...(description === undefined ? [] : [escapeMarkdownText(description), ""]),
      ];
  // The header fills the block's lines; a longer header than the block pushes the page down.
  const filled = [
    ...header,
    ...Array.from({ length: Math.max(0, lines - header.length) }, () => ""),
  ];
  return `${filled.join("\n")}\n${body}`;
};
