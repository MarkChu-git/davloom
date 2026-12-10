import { headingsOf } from "../markdown/headings";
import { ANCHOR_MARK, headingTailStart } from "../markdown/prepare";
import { MDX_INLINE_MARK, MDX_SLOT_LANGUAGE } from "../mdx/slots";
import {
  applyEdits,
  isComment,
  isJsx,
  JSX_FLOW,
  rangeOf,
  type Edit,
  type MdxNode,
} from "./mdxTree";

// What makes an MDX page look the same as a Markdown page: the engine's own Markdown renderer draws
// its Markdown, and MDX compiles only its JSX. This remark plugin runs after MDX has parsed a page.
// It cuts the Markdown between the JSX out of the source, as the author wrote it, and gives it to
// one `DocsMdxBody` element, with a fence (`MDX_SLOT_LANGUAGE`) or a mark (`MDX_INLINE_MARK`) where
// each piece of JSX was; the pieces become that element's children, which it draws in those places.
// So a paragraph, a list, a table, a code fence or a callout written as `:::note` is drawn by
// `DocMarkdown`, the component that draws them on a Markdown page, and a heading gets the anchor
// `headingsOf` gives it, which the table of contents and the search use.

/** The nodes of inline content: what stays inside a component that holds only a line of text. */
const PHRASING = new Set([
  "text",
  "emphasis",
  "strong",
  "delete",
  "inlineCode",
  "break",
  "link",
  "linkReference",
  "image",
  "imageReference",
  "footnoteReference",
  "mdxJsxTextElement",
  "mdxTextExpression",
]);

/** The name of the element that draws a run of Markdown, and of the one each piece of JSX is in. */
export const BODY_NAME = "DocsMdxBody";
export const SLOT_NAME = "DocsMdxSlot";

const element = (name: string, children: MdxNode[], attributes: unknown[] = []): MdxNode => ({
  type: "mdxJsxFlowElement",
  name,
  attributes,
  children,
});

/** Where each line of a text starts. */
const lineStarts = (source: string): number[] => {
  const starts = [0];
  for (let at = source.indexOf("\n"); at !== -1; at = source.indexOf("\n", at + 1)) {
    starts.push(at + 1);
  }
  return starts;
};

/** The start of a line, as the blanks and `>` marks that carry a block on to its next lines. */
const carried = (prefix: string): string => {
  let out = "";
  for (const ch of prefix) out += ch === ">" || ch === "\t" ? ch : " ";
  return out;
};

/** A text with every character but the line breaks made a space. */
const blank = (text: string): string => {
  let out = "";
  for (const ch of text) out += ch === "\n" ? ch : " ";
  return out;
};

/**
 * Each line with up to `width` of its leading spaces, tabs and `>` taken off: the indent of a
 * component's children, and the marks of the quote a component is in.
 */
const dedent = (text: string, width: number): string =>
  width === 0
    ? text
    : text
        .split("\n")
        .map((line) => {
          let at = 0;
          while (at < width && (line[at] === " " || line[at] === "\t" || line[at] === ">")) at++;
          return line.slice(at);
        })
        .join("\n");

/** Turns the children of the page and of each of its components into Markdown and pieces of JSX. */
export const transformMdxTree = (tree: MdxNode, source: string, file: string): void => {
  const starts = lineStarts(source);
  /** Where a line starts, and where a line after the last would. */
  const lineStart = (line: number): number => starts[line] ?? source.length + 1;
  const top = tree.children ?? [];
  // The headings as the page's Markdown has them (`markdownOfMdx`), which has no code blocks: a line
  // of an `export` that starts with `#` is none. Blanked in place, so each keeps its line.
  const code = top.filter((node) => node.type === "mdxjsEsm");
  const visible = applyEdits(
    source,
    0,
    source.length,
    code.map((node) => {
      const { from, to } = rangeOf(node, file);
      return { from, to, text: blank(source.slice(from, to)) };
    }),
  );
  const anchors = new Map(headingsOf(visible).map((heading) => [heading.line, heading.id]));

  const startOfLine = (offset: number): number => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (lineStart(middle) <= offset) low = middle;
      else high = middle - 1;
    }
    return lineStart(low);
  };

  /** A component: its children become Markdown and JSX, unless they are a line of text. */
  const component = (node: MdxNode): MdxNode => {
    if (node.type === "mdxJsxFlowElement" && node.children !== undefined) {
      const inline = node.children.every((child) => PHRASING.has(child.type));
      if (!inline) node.children = content(node.children);
    }
    return node;
  };

  /** The children of the page or of a component, as one run of Markdown with its pieces of JSX. */
  const content = (nodes: readonly MdxNode[], page = false): MdxNode[] => {
    const children = nodes.filter((node) => !isComment(node));
    const first = children[0];
    const last = children.at(-1);
    if (first === undefined || last === undefined) return [];
    // A component that holds only components keeps them as they are, so `Tabs` sees its `Tab`s. The
    // page itself is always one run of Markdown, so it sits in the renderer's frame as a Markdown page.
    if (!page && children.every((node) => JSX_FLOW.has(node.type))) return children.map(component);
    const start = startOfLine(rangeOf(first, file).from);
    const { to: end } = rangeOf(last, file);
    const edits: Edit[] = [];
    const slots: MdxNode[] = [];

    const visit = (node: MdxNode, topLevel: boolean): void => {
      const { from, to } = rangeOf(node, file);
      if (isComment(node)) {
        edits.push({ from, to, text: "" });
        return;
      }
      if (isJsx(node)) {
        const index = slots.length;
        slots.push(element(SLOT_NAME, [component(node)]));
        if (JSX_FLOW.has(node.type)) {
          const prefix = carried(source.slice(startOfLine(from), from));
          edits.push({
            from,
            to,
            text: `\`\`\`${MDX_SLOT_LANGUAGE}\n${prefix}${index}\n${prefix}\`\`\``,
          });
        } else {
          edits.push({ from, to, text: `${MDX_INLINE_MARK}${index}${MDX_INLINE_MARK}` });
        }
        return;
      }
      if (node.type === "heading") {
        const line = rangeOf(node, file).line - 1;
        const id = anchors.get(line);
        if (id !== undefined) {
          const begin = lineStart(line);
          const text = source.slice(begin, lineStart(line + 1) - 1);
          edits.push({
            from: begin + headingTailStart(text),
            to: begin + text.length,
            text: ` ${ANCHOR_MARK}${id}${ANCHOR_MARK}`,
          });
        } else if (topLevel) {
          // A heading the table of contents cannot see would get an anchor of its own run of
          // Markdown, which another heading of the page may already have.
          throw new Error(
            `${file}:${line + 1}: write this heading as "## Title" at the start of its line, with no ` +
              "spaces before it, also inside a component, so it gets the anchor the table of contents links to",
          );
        }
      }
      for (const child of node.children ?? []) visit(child, false);
    };

    // The comments between the first child and the last are cut out with the rest.
    for (const node of nodes.slice(nodes.indexOf(first), nodes.indexOf(last) + 1)) {
      visit(node, true);
    }
    const width = rangeOf(first, file).column - 1;
    const markdown = dedent(applyEdits(source, start, end, edits), width);
    return [
      element(BODY_NAME, slots, [{ type: "mdxJsxAttribute", name: "markdown", value: markdown }]),
    ];
  };

  const rest = top.filter((node) => node.type !== "mdxjsEsm");
  tree.children = [...code, ...content(rest, true)];
};

/** The remark plugin: `transformMdxTree` on the page MDX parsed, with the file's text. */
export const remarkDocsBody =
  () =>
  (tree: MdxNode, file: { readonly value: unknown; readonly path?: string }): void => {
    transformMdxTree(tree, String(file.value), file.path ?? "page.mdx");
  };
