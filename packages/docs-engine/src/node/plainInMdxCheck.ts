import { createProcessor } from "@mdx-js/mdx";
import type { NotPlainInMdx } from "../markdown/plainInMdx";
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
  const here = meanings(parse(markdown, original));
  const length = Math.max(here.length, there.length);
  for (let index = 0; index < length; index++) {
    if (here[index]?.key !== there[index]?.key) {
      return {
        line: there[index]?.line ?? here[index]?.line ?? 1,
        reason: "this line would read differently in an MDX page than on its own page",
      };
    }
  }
  return undefined;
};
