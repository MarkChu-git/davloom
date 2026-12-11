import { createProcessor } from "@mdx-js/mdx";
import { fenceAfter } from "../markdown/headings";
import { directivesInMdx, type NotPlainInMdx } from "../markdown/plainInMdx";
import { directiveEnd, matchDirective } from "../markdown/prepare";
import type { MdxNode } from "./mdxTree";

// The proof that an included Markdown file, made plain for an MDX page (`plainInMdx`), means there
// what it means on its own: MDX parses the escaped text, Markdown parses the file as the renderer
// reads it (no raw HTML, no `<https://…>` links and no indented code, as the renderer has none),
// and the two must give the same text, code and links, with no piece of JSX or expression at all.

/**
 * A remark plugin that turns off what the renderer does not read: raw HTML, autolinks in angle
 * brackets and indented code. Done as remark-mdx does it, by a micromark extension in the
 * processor's data.
 */
function likeTheRenderer(this: unknown): void {
  // A unified processor is a callable object: a function. Anything else would leave the check
  // reading HTML the renderer shows as text, so it stops instead.
  if ((typeof this !== "object" && typeof this !== "function") || this === null) {
    throw new Error("likeTheRenderer runs only as a remark plugin");
  }
  const data: unknown = Reflect.apply(Reflect.get(this, "data"), this, []);
  if (typeof data !== "object" || data === null) {
    throw new Error("likeTheRenderer found no processor data to add its extension to");
  }
  const existing: unknown = Reflect.get(data, "micromarkExtensions");
  const list: unknown[] = Array.isArray(existing) ? existing : [];
  list.push({ disable: { null: ["autolink", "codeIndented", "htmlFlow", "htmlText"] } });
  Reflect.set(data, "micromarkExtensions", list);
}

const mdx = createProcessor();
const markdown = createProcessor({ format: "md", remarkPlugins: [likeTheRenderer] });

/** What a reader gets from a node: its kind, its text or code, and where a link goes. */
interface Meaning {
  readonly kind: string;
  readonly line: number;
}

const meanings = (tree: MdxNode): (Meaning & { readonly key: string })[] => {
  const out: (Meaning & { readonly key: string })[] = [];
  const visit = (node: MdxNode): void => {
    const url: unknown = Reflect.get(node, "url");
    const lang: unknown = Reflect.get(node, "lang");
    out.push({
      kind: node.type,
      line: node.position?.start.line ?? 1,
      key: [
        node.type,
        node.value ?? "",
        typeof url === "string" ? url : "",
        typeof lang === "string" ? lang : "",
      ].join("\u0000"),
    });
    for (const child of node.children ?? []) visit(child);
  };
  visit(tree);
  return out;
};

const parse = (processor: typeof mdx, text: string): MdxNode =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- mdast, typed as the few shapes the engine reads
  processor.parse(text) as unknown as MdxNode;

/**
 * The lines that open and close a container (`:::warning{…}` to `:::`), outside code fences. The
 * renderer cuts the page there, so a paragraph, and a code span in it, ends at such a line; a
 * parser that knows no containers reads the line as text of the paragraph around it.
 */
const containerLines = (lines: readonly string[]): Set<number> => {
  const found = new Set<number>();
  let fence: string | undefined;
  for (const [index, line] of lines.entries()) {
    const before = fence;
    fence = fenceAfter(line, fence);
    if (before !== undefined || fence !== undefined || matchDirective(line) === undefined) continue;
    const end = directiveEnd(lines, index);
    if (end < 0) continue;
    found.add(index);
    found.add(end);
  }
  return found;
};

/** A text with the given lines put as thematic breaks, which end a paragraph as a container does. */
const cutAt = (lines: readonly string[], cuts: ReadonlySet<number>): string =>
  lines.map((line, index) => (cuts.has(index) ? "***" : line)).join("\n");

/**
 * Where an included Markdown file, made plain for an MDX page, would read otherwise there than on
 * its own page, or `undefined` when it reads the same.
 */
export const checkPlainInMdx = (original: string, plain: string): NotPlainInMdx | undefined => {
  let inMdx: MdxNode;
  try {
    inMdx = parse(mdx, plain);
  } catch (error) {
    const line: unknown =
      typeof error === "object" && error !== null ? Reflect.get(error, "line") : undefined;
    const reason = error instanceof Error ? error.message : String(error);
    return {
      line: typeof line === "number" ? line : 1,
      reason: `an MDX page cannot read this Markdown: ${reason}`,
    };
  }
  const there = meanings(inMdx);
  const code = there.find((meaning) => meaning.kind.startsWith("mdx"));
  if (code !== undefined) {
    return { line: code.line, reason: "an MDX page would read this as code, not as text" };
  }
  // The engine reads a container's lines itself, from the text `directivesInMdx` gives it back, and
  // the Markdown between them as paragraphs of their own: both sides are compared that way.
  const originalLines = original.split("\n");
  const plainLines = plain.split("\n");
  const cuts = containerLines(originalLines);
  const restored = directivesInMdx(plain).split("\n");
  for (const index of cuts) {
    if (restored[index] !== originalLines[index]) {
      return {
        line: index + 1,
        reason: "this line would read differently in an MDX page than on its own page",
      };
    }
  }
  const here = meanings(parse(markdown, cutAt(originalLines, cuts)));
  let cutThere = there;
  if (cuts.size > 0) {
    try {
      cutThere = meanings(parse(mdx, cutAt(plainLines, cuts)));
    } catch {
      return {
        line: (cuts.values().next().value ?? 0) + 1,
        reason: "this line would read differently in an MDX page than on its own page",
      };
    }
  }
  const length = Math.max(here.length, cutThere.length);
  for (let index = 0; index < length; index++) {
    if (here[index]?.key !== cutThere[index]?.key) {
      return {
        line: cutThere[index]?.line ?? here[index]?.line ?? 1,
        reason: "this line would read differently in an MDX page than on its own page",
      };
    }
  }
  return undefined;
};
