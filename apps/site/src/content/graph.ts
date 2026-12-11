import { buildDocsGraphFromLinks, type DocsGraph } from "@davloom/docs-engine/graph";
import type { Locale } from "../i18n/locale";
import { linksOf } from "./docs";
import { nav } from "./nav";

// The links between the pages of the documentation, which the engine reads from their Markdown: the
// lists under each page and the map of the "Links between pages" page show them. Computed once per
// language, from the links every page knows of every file without loading its text, so it costs
// no request.

const graphs = new Map<Locale, DocsGraph>();

/** The graph of the documentation's pages in a language. */
export const docsGraph = (locale: Locale): DocsGraph => {
  let graph = graphs.get(locale);
  if (graph === undefined) {
    graph = buildDocsGraphFromLinks(nav, linksOf, locale);
    graphs.set(locale, graph);
  }
  return graph;
};
