import { DOC_PAGES, type DocPage } from "./nav";

// Every Markdown file the documentation reads, by its path from the repository root. The files
// are read at build time, so the prerendered pages hold their text and the browser fetches none.
const sources = import.meta.glob<string>(["../../../../docs/**/*.md", "../../content/*.md"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const byFile = new Map(
  Object.entries(sources).map(([path, text]) => [
    path
      .replace(/^(\.\.\/)+docs\//, "docs/")
      .replace(/^\.\.\/\.\.\/content\//, "apps/site/content/"),
    text,
  ]),
);

/** The Markdown of a page. A page the navigation lists always has its file, so a gap is a bug. */
export const sourceOf = (page: DocPage): string => {
  const text = byFile.get(page.file);
  if (text === undefined) throw new Error(`The documentation has no file ${page.file}`);
  return text;
};

/** The page's own title: its first heading. */
export const titleOf = (page: DocPage): string =>
  /^#\s+(.+)$/m.exec(sourceOf(page))?.[1]?.trim() ?? page.label;

export const allSources = (): readonly (readonly [DocPage, string])[] =>
  DOC_PAGES.map((page) => [page, sourceOf(page)] as const);
