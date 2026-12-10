// The few shapes of an MDX syntax tree (mdast with remark-mdx) that the engine reads, typed here so
// the engine needs no package of types for them.

export interface MdxPoint {
  readonly line: number;
  readonly column: number;
  readonly offset?: number;
}

export interface MdxNode {
  type: string;
  position?: { readonly start: MdxPoint; readonly end: MdxPoint };
  children?: MdxNode[];
  name?: string | null;
  attributes?: unknown[];
  value?: string;
  depth?: number;
  data?: { readonly estree?: { readonly body: readonly unknown[] } | null };
}

/** The nodes that are JSX or a JavaScript expression, in a block of their own or inside a line. */
export const JSX_FLOW = new Set(["mdxJsxFlowElement", "mdxFlowExpression"]);
export const JSX_TEXT = new Set(["mdxJsxTextElement", "mdxTextExpression"]);

export const isJsx = (node: MdxNode): boolean => JSX_FLOW.has(node.type) || JSX_TEXT.has(node.type);

/** An expression that holds no code, only a comment: `{/* a note *\/}`. It shows nothing. */
export const isComment = (node: MdxNode): boolean =>
  (node.type === "mdxFlowExpression" || node.type === "mdxTextExpression") &&
  node.data?.estree?.body.length === 0;

/** Where a node starts and ends in the source, as offsets, and the line and column it starts at. */
export const rangeOf = (
  node: MdxNode,
  file: string,
): { from: number; to: number; line: number; column: number } => {
  const from = node.position?.start.offset;
  const to = node.position?.end.offset;
  if (node.position === undefined || from === undefined || to === undefined) {
    throw new Error(`${file}: the MDX parser gave a ${node.type} no place in the file`);
  }
  return { from, to, line: node.position.start.line, column: node.position.start.column };
};

/** One change to a text: `[from, to)` becomes `text`. */
export interface Edit {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

/** `source` from `start` to `end` with the edits, which lie in that range and do not overlap, made. */
export const applyEdits = (
  source: string,
  start: number,
  end: number,
  edits: readonly Edit[],
): string => {
  const sorted = edits.toSorted((a, b) => a.from - b.from);
  let out = "";
  let at = start;
  for (const edit of sorted) {
    out += source.slice(at, edit.from) + edit.text;
    at = edit.to;
  }
  return out + source.slice(at, end);
};

/** What follows `to` up to the next line that holds anything: the line breaks that a cut leaves. */
export const afterBreaks = (source: string, to: number): number => {
  let at = to;
  while (source[at] === "\n" || source[at] === "\r") at++;
  return at;
};

/** Whether a character only frames a line: a blank, or the `>` of a quote. */
const framing = (ch: string | undefined): boolean => ch === " " || ch === "\t" || ch === ">";

/**
 * The cut that takes a comment (`{/* … *\/}`) out of the source. A comment alone on its lines goes
 * with them, from the start of its first line (its indent and the `>` of a quote) through one line
 * break, so the lines around it stay as they were; one that shares a line with text goes alone.
 */
export const commentCut = (source: string, from: number, to: number): Edit => {
  let start = from;
  while (framing(source[start - 1])) start--;
  let end = to;
  while (source[end] === " " || source[end] === "\t" || source[end] === "\r") end++;
  const alone =
    (start === 0 || source[start - 1] === "\n") && (end === source.length || source[end] === "\n");
  return alone
    ? { from: start, to: Math.min(end + 1, source.length), text: "" }
    : { from, to, text: "" };
};
