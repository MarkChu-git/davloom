import { readFile } from "node:fs/promises";
import { compile, type CompileOptions } from "@mdx-js/mdx";
import { remarkDocsBody } from "./mdxBody";
import { markdownOfMdx } from "./mdxMarkdown";

export { markdownOfMdx };

// MDX for a documentation site, as a Vite plugin: `@davloom/docs-engine/mdx/vite`. A host that does
// not add it has no MDX compiler in its build and no MDX code in its pages. Node and Bun only: a
// bundler config imports this entry, never a page.
//
// An MDX file is code. Compiling it runs nothing, but the page it becomes runs its imports and
// expressions in the build that prerenders it and in every reader's browser, so MDX files must be the
// host's own content, reviewed as its code is. Nothing here compiles text from anywhere else.

/** The query that asks for the Markdown of an MDX file instead of its page: `page.mdx?markdown`. */
export const MARKDOWN_QUERY = "markdown";

export interface DocsMdxOptions {
  /**
   * A module that exports `useMDXComponents()`, which each page then imports for its components.
   * Without one, as by default, a page takes them from the `components` the host passes when it
   * draws it (`createMdxPages(modules, mdxComponents)`), and imports nothing but React's JSX
   * runtime: the components stay in the chunk of the documentation's route, so adding an MDX page
   * splits none of the chunks the other pages load.
   */
  readonly providerImportSource?: string;
  /** More remark plugins, run before the engine's own. */
  readonly remarkPlugins?: CompileOptions["remarkPlugins"];
}

/** The parts of a Vite plugin this one has, typed here so the engine does not depend on Vite. */
export interface DocsMdxPlugin {
  readonly name: string;
  readonly enforce: "pre";
  load(this: { addWatchFile?: (file: string) => void } | void, id: string): Promise<string | null>;
  transform(code: string, id: string): Promise<{ code: string; map: null } | null>;
}

/** The path of a module id and whether its query asks for Markdown. */
export const readId = (id: string): { path: string; markdown: boolean; query: boolean } => {
  const mark = id.indexOf("?");
  if (mark === -1) return { path: id, markdown: false, query: false };
  const query = new URLSearchParams(id.slice(mark + 1));
  return { path: id.slice(0, mark), markdown: query.has(MARKDOWN_QUERY), query: true };
};

/** Compiles one MDX file into the module of its page: a component, `default`. */
export const compileMdx = async (
  source: string,
  path: string,
  options: DocsMdxOptions = {},
): Promise<string> =>
  // The page imports React itself, as every other module of a React site does: a page that imported
  // only React's JSX runtime would have a bundler split React from its JSX runtime into two chunks,
  // and every page of the site would load one more.
  'import "react";\n' +
  String(
    await compile(
      { value: source, path },
      {
        jsxImportSource: "react",
        providerImportSource: options.providerImportSource,
        remarkPlugins: [...(options.remarkPlugins ?? []), remarkDocsBody],
      },
    ),
  );

/**
 * The plugin. A file that ends in `.mdx` becomes a module whose `default` is its page, and
 * `file.mdx?markdown` a module whose `default` is the page's Markdown (`markdownOfMdx`), which is
 * what `import.meta.glob(..., { query: "?markdown", import: "default", eager: true })` gives
 * `createDocsContent` beside the Markdown files read with `?raw`.
 */
export const docsMdx = (options: DocsMdxOptions = {}): DocsMdxPlugin => ({
  name: "davloom-docs-mdx",
  enforce: "pre",
  async load(id) {
    const { path, markdown } = readId(id);
    if (!markdown || !path.endsWith(".mdx")) return null;
    this?.addWatchFile?.(path);
    const text = markdownOfMdx(await readFile(path, "utf8"), path);
    return `export default ${JSON.stringify(text)};\n`;
  },
  async transform(code, id) {
    const { path, query } = readId(id);
    if (query || !path.endsWith(".mdx")) return null;
    return { code: await compileMdx(code, path, options), map: null };
  },
});
