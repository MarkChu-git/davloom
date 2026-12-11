import { createProcessor } from "@mdx-js/mdx";
import { atxHeading } from "../markdown/headings";
import { directivesInMdx } from "../markdown/plainInMdx";
import {
  afterBreaks,
  applyEdits,
  commentCut,
  isComment,
  isJsx,
  rangeOf,
  type Edit,
  type MdxNode,
} from "./mdxTree";

// The Markdown of an MDX page: what its `.md` file, "Copy page as Markdown", the search, the table
// of contents and llms-full.txt read, and what the page's own heading anchors are counted from
// (src/node/mdxBody.ts), so the two always agree. It is the file as its author wrote it, less what
// only code reads: the `import` and `export` blocks, and expressions that hold only a comment. The
// JSX stays, as written, so a reader or a model sees the components' text and names, except in a
// heading, whose text is what a reader sees: `## Use <Badge>new</Badge>` is `## Use new`. Done on the
// syntax tree MDX itself parses, cutting each node out of the source by its place, as Fumadocs'
// remark-llms writes the Markdown of a page (fumadocs-core, MIT; apps/site/THIRD_PARTY.md).
//
// A line inside code (an expression, or a tag and its attributes) that would read as a heading or
// as the fence of a code block, as in a template literal, is indented by four spaces, so the table of
// contents and the search do not take it for one.

const parser = createProcessor();

/** A code fence's opening or closing line, as `headingsOf` reads one. */
const FENCE = /^\s{0,3}(?:`{3}|~{3})/;

/** The Markdown of an MDX page, and where a place in the file is in it. */
export interface MdxMarkdown {
  readonly markdown: string;
  /** The line of the Markdown, counted from 0, that holds the text at an offset of the file. */
  readonly lineOf: (offset: number) => number;
}

const breaks = (text: string): number => text.split("\n").length - 1;

/** Where the line that holds an offset starts. */
const lineStart = (source: string, offset: number): number =>
  source.lastIndexOf("\n", offset - 1) + 1;

/** Where the line that holds an offset ends: its line break, or the end of the file. */
const lineEnd = (source: string, offset: number): number => {
  const at = source.indexOf("\n", offset);
  return at === -1 ? source.length : at;
};

/** The parts of an element that are code, not Markdown: its opening tag and its closing one. */
const tagsOf = (node: MdxNode, file: string): { from: number; to: number }[] => {
  const { from, to } = rangeOf(node, file);
  const children = node.children ?? [];
  const first = children[0];
  const last = children.at(-1);
  if (first === undefined || last === undefined) return [{ from, to }];
  return [
    { from, to: rangeOf(first, file).from },
    { from: rangeOf(last, file).to, to },
  ];
};

/**
 * The lines of an element's tags that hold no Markdown: those of its opening tag before the line
 * its first child starts on, and those of its closing tag after the line its last child ends on. A
 * child's own lines, with the indent before it, are Markdown, so an indented code fence stays one.
 */
const tagLinesOf = (
  node: MdxNode,
  source: string,
  file: string,
): { from: number; to: number }[] => {
  const [opening, closing] = tagsOf(node, file);
  if (opening === undefined || closing === undefined) return tagsOf(node, file);
  return [
    { from: opening.from, to: lineStart(source, opening.to) },
    { from: lineEnd(source, closing.from), to: closing.to },
  ];
};

/**
 * The Markdown of an MDX file, with the line each place of the file has in it. Throws, with the
 * place, for a file that is not valid MDX, so a build stops on it.
 */
export const mdxMarkdown = (source: string, file = "page.mdx"): MdxMarkdown => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- mdast with remark-mdx, typed as the few shapes the engine reads
  const tree = parser.parse({ value: source, path: file }) as unknown as MdxNode;
  const edits: Edit[] = [];

  /** Indents each line that starts inside `[from, to)` and reads as a heading or a fence. */
  const quiet = (from: number, to: number): void => {
    for (let at = source.indexOf("\n", from); at !== -1 && at + 1 < to;) {
      const start = at + 1;
      at = source.indexOf("\n", start);
      const line = source.slice(start, at === -1 ? source.length : at);
      if (atxHeading(line) !== undefined || FENCE.test(line)) {
        edits.push({ from: start, to: start, text: "    " });
      }
    }
  };

  const visit = (node: MdxNode, inHeading: boolean): void => {
    for (const child of node.children ?? []) {
      const { from, to } = rangeOf(child, file);
      if (child.type === "mdxjsEsm") {
        edits.push({ from, to: afterBreaks(source, to), text: "" });
      } else if (isComment(child)) {
        edits.push(commentCut(source, from, to));
      } else if (inHeading && child.type === "mdxJsxTextElement") {
        for (const tag of tagsOf(child, file)) edits.push({ ...tag, text: "" });
        visit(child, true);
      } else if (child.type === "code") {
        // A fenced code block whose fence `headingsOf` does not read as one (indented four spaces or
        // more inside a component, where MDX still reads a fence): its lines are code, never headings.
        const opening = source.slice(lineStart(source, from), lineEnd(source, from));
        if (!FENCE.test(opening)) quiet(from, to);
      } else if (isJsx(child)) {
        const code =
          child.type === "mdxJsxFlowElement" || child.type === "mdxJsxTextElement"
            ? tagLinesOf(child, source, file)
            : [{ from, to }];
        for (const range of code) quiet(range.from, range.to);
        visit(child, inHeading);
      } else {
        visit(child, inHeading || child.type === "heading");
      }
    }
  };
  visit(tree, false);

  const edited = applyEdits(source, 0, source.length, edits);
  let lead = 0;
  while (edited[lead] === "\n" || edited[lead] === "\r") lead++;
  // A container written with escaped braces (`:::tip\{title="x"\}`) is the container it draws.
  const markdown = directivesInMdx(edited.slice(lead));
  const trimmed = breaks(edited.slice(0, lead));

  const lineOf = (offset: number): number => {
    let line = breaks(source.slice(0, offset)) - trimmed;
    for (const edit of edits) {
      if (edit.to <= offset) {
        line += breaks(edit.text) - breaks(source.slice(edit.from, edit.to));
      }
    }
    return line;
  };
  return { markdown, lineOf };
};

/**
 * The Markdown of an MDX file. Throws, with the place, for a file that is not valid MDX, so a build
 * stops on it.
 */
export const markdownOfMdx = (source: string, file = "page.mdx"): string =>
  mdxMarkdown(source, file).markdown;
