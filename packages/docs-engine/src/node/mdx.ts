import { readFile } from "node:fs/promises";
import { compile, type CompileOptions } from "@mdx-js/mdx";
import { docsPageMeta } from "../content/meta";
import { remarkDocsBody } from "./mdxBody";
import { markdownOfMdx } from "./mdxMarkdown";
import { pageSourceFromDisk } from "./source";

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

/**
 * The query that asks for what every page needs to know of a file without its text (`docsPageMeta`
 * of the Markdown `?markdown` gives): `page.md?docmeta`.
 */
export const META_QUERY = "docmeta";

export interface DocsMdxOptions {
  /**
   * The one folder of the site's files, the same one its build gives `writeSiteFiles`: an include
   * marked `cwd` resolves its path from it, and no include reads a file outside it.
   */
  readonly root: string;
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
  /** Vite calls it with its plugin context, whose `addWatchFile` it uses when there is one. */
  transform(this: unknown, code: string, id: string): Promise<{ code: string; map: null } | null>;
}

/** The `addWatchFile` of a Vite plugin context, bound to it, or undefined where there is none. */
const watcherOf = (context: unknown): ((file: string) => void) | undefined => {
  if (typeof context !== "object" || context === null || !("addWatchFile" in context)) {
    return undefined;
  }
  const { addWatchFile } = context;
  if (typeof addWatchFile !== "function") return undefined;
  return (file) => {
    Reflect.apply(addWatchFile, context, [file]);
  };
};

/** The path of a module id and whether its query asks for Markdown or for what a page knows of it. */
export const readId = (
  id: string,
): { path: string; markdown: boolean; meta: boolean; query: boolean } => {
  const mark = id.indexOf("?");
  if (mark === -1) return { path: id, markdown: false, meta: false, query: false };
  const query = new URLSearchParams(id.slice(mark + 1));
  return {
    path: id.slice(0, mark),
    markdown: query.has(MARKDOWN_QUERY),
    meta: query.has(META_QUERY),
    query: true,
  };
};

/** Compiles one MDX file into the module of its page: a component, `default`. */
export const compileMdx = async (
  source: string,
  path: string,
  options: Omit<DocsMdxOptions, "root"> = {},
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
 * what `import.meta.glob(..., { query: "?markdown", import: "default" })` gives `createDocsContent`
 * (eager as its `sources`, or on demand as its `load`). `file.mdx?docmeta` is what every page needs
 * to know of that Markdown (`docsPageMeta`), for its `meta`. `file.md?markdown` is a Markdown file's text with its includes taken in and
 * its frontmatter as its header (`pageSourceFromDisk`), for the same glob.
 */
export const docsMdx = (options: DocsMdxOptions): DocsMdxPlugin => ({
  name: "davloom-docs-mdx",
  enforce: "pre",
  async load(id) {
    const { path, markdown, meta } = readId(id);
    const mdx = path.endsWith(".mdx");
    if (!(markdown || meta) || !(mdx || path.endsWith(".md"))) return null;
    const watch = (file: string) => this?.addWatchFile?.(file);
    watch(path);
    // A Markdown file's text as a page reads it, with its includes taken in and its frontmatter
    // as its header, worked out here at build time so no page's script carries that code. The
    // files it includes are watched too, so a change to one reloads the page.
    const source = pageSourceFromDisk(await readFile(path, "utf8"), path, options.root, watch);
    const text = mdx ? markdownOfMdx(source, path) : source;
    return `export default ${JSON.stringify(meta ? docsPageMeta(text) : text)};\n`;
  },
  async transform(code, id) {
    const { path, query } = readId(id);
    if (query || !path.endsWith(".mdx")) return null;
    // The page compiles from the same text its Markdown is read from: includes taken in, and its
    // frontmatter as its header.
    const source = pageSourceFromDisk(code, path, options.root, watcherOf(this));
    return { code: await compileMdx(source, path, options), map: null };
  },
});
