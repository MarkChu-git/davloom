import { prepare, type Block, type CodeSpec } from "../markdown/prepare";
import { MERMAID_LANGUAGE } from "./detect";

const fromSpec = (spec: CodeSpec): string[] => (spec.lang === MERMAID_LANGUAGE ? [spec.code] : []);

const fromBlock = (block: Block): string[] => {
  if (block.kind === "code") return fromSpec(block.spec);
  if (block.kind === "codegroup") return block.items.flatMap(fromSpec);
  if (block.kind === "example") return mermaidSources(block.code);
  if (block.kind === "directive") return mermaidSources(block.body);
  return [];
};

/**
 * The text of every Mermaid diagram of a page, as `DocMarkdown` will hand it to the diagram: the
 * fences of the page and those in its tabs, steps, callouts, accordions and examples, in order. A
 * build draws each of them.
 */
export function mermaidSources(markdown: string): string[] {
  return prepare(markdown).blocks.flatMap(fromBlock);
}
