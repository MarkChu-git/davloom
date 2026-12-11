import { hrefAttributes } from "@davloom/docs-engine/graph";
import { describe, expect, it } from "vitest";
import type { Locale } from "../i18n/locale";
import { loadAllSources, sourceOf } from "./docs";
import { docsGraph } from "./graph";
import {
  DOC_PAGES,
  GRAPH_PATH,
  GRAPH_PATHS,
  PRERENDERED_PATHS,
  docPath,
  nav,
  pageBySlug,
} from "./nav";

// The pages' text loads when a page shows it; these read every page's.
await loadAllSources();

// The graph of this site's documentation: every page is a node, every link between two pages an
// edge, in both languages, Markdown and MDX pages alike.

const LOCALES: readonly Locale[] = ["en", "zh-CN"];

const edgesOf = (locale: Locale) =>
  docsGraph(locale).edges.map((edge) => `${edge.source}->${edge.target}`);

const fileOf = (slug: string) => {
  const page = pageBySlug(slug);
  if (page === undefined) throw new Error(`no page ${slug}`);
  return page.file;
};

describe("the graph of the documentation", () => {
  it.each(LOCALES)(
    "has every page in %s, in the order of the sidebar, at its address",
    (locale) => {
      const graph = docsGraph(locale);
      expect(graph.nodes.map((node) => node.id)).toEqual(DOC_PAGES.map((page) => page.file));
      expect(graph.nodes.map((node) => node.href)).toEqual(
        DOC_PAGES.map((page) => docPath(page, locale)),
      );
    },
  );

  it.each(LOCALES)("in %s, links only pages, each pair once, and no page to itself", (locale) => {
    const files = new Set(DOC_PAGES.map((page) => page.file));
    const { edges } = docsGraph(locale);
    expect(edges.length).toBeGreaterThan(5);
    for (const edge of edges) {
      expect(files.has(edge.source) && files.has(edge.target)).toBe(true);
      expect(edge.source).not.toBe(edge.target);
    }
    const keys = edgesOf(locale);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each<[Locale, string, string]>([
    ["en", "", "quickstart"],
    ["en", "quickstart", "connect"],
    ["zh-CN", "", "quickstart"],
    ["zh-CN", "quickstart", "connect"],
    // An MDX page: a Markdown link and the `href` of a Card.
    ["en", "writing/mdx", "writing"],
    ["en", "writing/mdx", "writing/code"],
    ["zh-CN", "writing/mdx", "writing/code"],
  ])("in %s, has the link from %j to %j", (locale, from, to) => {
    expect(edgesOf(locale)).toContain(`${fileOf(from)}->${fileOf(to)}`);
  });

  it.each(LOCALES)("in %s, has the links the page shows, as the site resolves them", (locale) => {
    // Each edge's target is the address a link of the source page's text resolves to.
    for (const edge of docsGraph(locale).edges) {
      const source = DOC_PAGES.find((page) => page.file === edge.source);
      const target = DOC_PAGES.find((page) => page.file === edge.target);
      if (source === undefined || target === undefined) throw new Error("an edge to no page");
      const text = sourceOf(source, locale);
      // A component's `href` (an MDX Card) is resolved as the page's Markdown links are.
      const shown = [
        nav.rewriteLinks(source.file, text, locale),
        ...hrefAttributes(text).map((href) => nav.resolveLink(source.file, href, locale)),
      ].join("\n");
      expect(shown, `${edge.source}->${edge.target}`).toContain(docPath(target, locale));
    }
  });

  it("is built once for each language", () => {
    expect(docsGraph("en")).toBe(docsGraph("en"));
    expect(docsGraph("zh-CN")).not.toBe(docsGraph("en"));
  });
});

describe("the address of the map", () => {
  it("is below the documentation, at an address no page has, in each language", () => {
    expect(GRAPH_PATH).toBe("/docs/graph");
    expect(nav.pageByPath(GRAPH_PATH)).toBeUndefined();
    expect(GRAPH_PATHS).toEqual(["/docs/graph", "/zh/docs/graph"]);
    for (const path of GRAPH_PATHS) expect(PRERENDERED_PATHS).not.toContain(path);
  });
});
