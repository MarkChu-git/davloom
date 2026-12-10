import { createProcessor } from "@mdx-js/mdx";
import { applyEdits, isComment, rangeOf, type Edit, type MdxNode } from "./mdxTree";

// The Markdown of an MDX page: what its `.md` file, "Copy page as Markdown", the search, the table
// of contents and llms-full.txt read. It is the file as its author wrote it, less what only code
// reads: the `import` and `export` blocks, and expressions that hold only a comment. The JSX stays,
// as written, so a reader or a model sees the components' text and names. Done on the syntax tree
// MDX itself parses, cutting each node out of the source by its place, as Fumadocs' remark-llms
// writes the Markdown of a page (fumadocs-core, MIT; apps/site/THIRD_PARTY.md).

const parser = createProcessor();

/** What follows `to` up to the next line that holds anything: the line breaks that a cut leaves. */
const afterBreaks = (source: string, to: number): number => {
  let at = to;
  while (source[at] === "\n" || source[at] === "\r") at++;
  return at;
};

/**
 * The Markdown of an MDX file. Throws, with the place, for a file that is not valid MDX, so a build
 * stops on it.
 */
export const markdownOfMdx = (source: string, file = "page.mdx"): string => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- mdast with remark-mdx, typed as the few shapes the engine reads
  const tree = parser.parse({ value: source, path: file }) as unknown as MdxNode;
  const edits: Edit[] = [];
  const visit = (node: MdxNode): void => {
    for (const child of node.children ?? []) {
      if (child.type === "mdxjsEsm" || (child.type === "mdxFlowExpression" && isComment(child))) {
        const { from, to } = rangeOf(child, file);
        edits.push({ from, to: afterBreaks(source, to), text: "" });
      } else {
        visit(child);
      }
    }
  };
  visit(tree);
  const markdown = applyEdits(source, 0, source.length, edits);
  let start = 0;
  while (markdown[start] === "\n" || markdown[start] === "\r") start++;
  return markdown.slice(start);
};
