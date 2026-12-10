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
