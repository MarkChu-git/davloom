import type { SitePage } from "../site/config";
import { mapProse, mapLinkDestinations, type SiteNav } from "../site/nav";

// The links between the pages of a site, read from their Markdown with the navigation the rest of
// the engine uses: a link to a page of the documentation is an edge, anything else (a section of the
// same page, another site, a file of the repository) is not. Pure functions of the description and
// the text, so a build, a test and a page compute the same graph.
//
// The shape (`nodes` with a page's address, title and description; `links` from page to page) is
// the one of Fumadocs' Graph View (`lib/build-graph.ts` in its documentation), with the edges kept
// in the order the pages and their links come in, so the layout drawn from it is the same each time.

/** A page of the graph. */
export interface DocsGraphNode {
  /** The page's file, which names it across languages. */
  readonly id: string;
  /** The page's address, in the graph's language. */
  readonly href: string;
  /** The page's label in the sidebar, in the graph's language. */
  readonly label: string;
  /** What the page says in a sentence, in the graph's language. */
  readonly description: string;
  /** The title of the group of the sidebar the page is in, in the graph's language. */
  readonly group: string;
}

/** A link from one page to another: the files of both pages. */
export interface DocsGraphEdge {
  readonly source: string;
  readonly target: string;
}

/** The pages of a site and the links between them, in the order of the sidebar. */
export interface DocsGraph {
  readonly nodes: readonly DocsGraphNode[];
  readonly edges: readonly DocsGraphEdge[];
}

/** What a page links to and what links to it, in the order of the sidebar. */
export interface DocsGraphNeighbours {
  readonly outgoing: readonly DocsGraphNode[];
  readonly incoming: readonly DocsGraphNode[];
}

/**
 * The value of each `href="…"` or `href='…'` attribute in a text: the links of raw HTML in Markdown
 * and of components in MDX (`<Card href="/docs/writing">`). Read with `indexOf`, once over the text.
 */
export const hrefAttributes = (text: string): string[] => {
  const found: string[] = [];
  for (let at = text.indexOf("href="); at !== -1; at = text.indexOf("href=", at + 5)) {
    // `data-href=` is another attribute: an attribute's name starts after a space or a line start.
    const before = text[at - 1];
    if (before !== undefined && !/\s/.test(before)) continue;
    const quote = text[at + 5];
    if (quote !== '"' && quote !== "'") continue;
    const end = text.indexOf(quote, at + 6);
    // With no closing quote here there is none after any later `href=` either.
    if (end === -1) break;
    found.push(text.slice(at + 6, end));
    at = end - 5;
  }
  return found;
};

/**
 * Every destination a page's Markdown links to, outside code, in the order they come in: the same
 * pieces of prose the page's link rewrite reads (`mapProseLinks`), so the graph holds the links the
 * page shows. The renderers have no indented code blocks and show an HTML comment in Markdown as
 * text, so a link there is shown, and counts.
 */
export const linkDestinations = (markdown: string): string[] => {
  const found: string[] = [];
  mapProse(markdown, (piece) => {
    mapLinkDestinations(piece, (href) => {
      found.push(href);
      return href;
    });
    found.push(...hrefAttributes(piece));
    return piece;
  });
  return found;
};

/**
 * The page a link of a page's file goes to, or `undefined` for one that goes to no page of the
 * documentation. The link is resolved as the page shows it (`nav.resolveLink`); an address of the
 * site may name a language (`/pt/docs/a`) and end in a slash.
 */
export const pageOfLink = <L extends string>(
  nav: SiteNav<L>,
  fromFile: string,
  href: string,
): SitePage | undefined => {
  const resolved = nav.resolveLink(fromFile, href.trim());
  if (!resolved.startsWith("/") || resolved.startsWith("//")) return undefined;
  const hashAt = resolved.indexOf("#");
  const path = hashAt === -1 ? resolved : resolved.slice(0, hashAt);
  const queryAt = path.indexOf("?");
  const bare = queryAt === -1 ? path : path.slice(0, queryAt);
  const trimmed = bare.length > 1 && bare.endsWith("/") ? bare.slice(0, -1) : bare;
  return nav.pageByPath(nav.locales.withoutLocale(trimmed));
};

/** The pages a page's Markdown links to, each once, in the order they first come in; not itself. */
export const linkedPages = <L extends string>(
  nav: SiteNav<L>,
  page: SitePage,
  markdown: string,
): SitePage[] => pagesOfLinks(nav, page, linkDestinations(markdown));

/**
 * The pages a page's links go to, given the links as `linkDestinations` reads them from its
 * Markdown: each once, in the order they first come in, and not the page itself.
 */
export const pagesOfLinks = <L extends string>(
  nav: SiteNav<L>,
  page: SitePage,
  hrefs: readonly string[],
): SitePage[] => {
  const seen = new Set<string>([page.file]);
  const pages: SitePage[] = [];
  for (const href of hrefs) {
    const target = pageOfLink(nav, page.file, href);
    if (target === undefined || seen.has(target.file)) continue;
    seen.add(target.file);
    pages.push(target);
  }
  return pages;
};

/**
 * The graph of a site's pages in a language: a node for every page, in the order of the sidebar,
 * and an edge for every page another one links to. `sourceOf` gives a page's Markdown in the
 * language (`DocsContent.sourceOf`); a page's links are read from it, relative to the page's own
 * file, as the page resolves them when it is shown.
 */
export const buildDocsGraph = <L extends string>(
  nav: SiteNav<L>,
  sourceOf: (page: SitePage, locale: L) => string,
  locale: L = nav.locales.DEFAULT_LOCALE,
): DocsGraph =>
  buildDocsGraphFromLinks(nav, (page, at) => linkDestinations(sourceOf(page, at)), locale);

/**
 * `buildDocsGraph` from each page's links instead of its Markdown: `linksOf` gives them as
 * `linkDestinations` reads them (`DocsContent.linksOf`), so a page that has not loaded the text of
 * every other page still has the whole graph.
 */
export const buildDocsGraphFromLinks = <L extends string>(
  nav: SiteNav<L>,
  linksOf: (page: SitePage, locale: L) => readonly string[],
  locale: L = nav.locales.DEFAULT_LOCALE,
): DocsGraph => {
  const nodes = nav.pages.map((page): DocsGraphNode => {
    const text = nav.pageText(page, locale);
    const group = nav.groupOf(page);
    return {
      id: page.file,
      href: nav.docPath(page, locale),
      label: text.label,
      description: text.description,
      group: group === undefined ? "" : nav.groupTitle(group.title, locale),
    };
  });
  const edges = nav.pages.flatMap((page) =>
    pagesOfLinks(nav, page, linksOf(page, locale)).map((target): DocsGraphEdge => ({
      source: page.file,
      target: target.file,
    })),
  );
  return { nodes, edges };
};

const NO_NEIGHBOURS: DocsGraphNeighbours = { outgoing: [], incoming: [] };
const NEIGHBOURS = new WeakMap<DocsGraph, ReadonlyMap<string, DocsGraphNeighbours>>();

/**
 * Every page's neighbours, from one pass over the edges, kept for as long as the graph is: a map
 * and its list of every page ask for all of them. An edge whose end is no page of the graph is left
 * out, and each neighbour comes once, in the order of the sidebar.
 */
const neighbourIndex = (graph: DocsGraph): ReadonlyMap<string, DocsGraphNeighbours> => {
  const known = NEIGHBOURS.get(graph);
  if (known !== undefined) return known;
  const ends = new Map(
    graph.nodes.map((node) => [node.id, { out: new Set<string>(), into: new Set<string>() }]),
  );
  for (const edge of graph.edges) {
    const from = ends.get(edge.source);
    const to = ends.get(edge.target);
    if (from === undefined || to === undefined) continue;
    from.out.add(edge.target);
    to.into.add(edge.source);
  }
  const index = new Map(
    [...ends].map(([id, { out, into }]): [string, DocsGraphNeighbours] => [
      id,
      {
        outgoing: graph.nodes.filter((node) => out.has(node.id)),
        incoming: graph.nodes.filter((node) => into.has(node.id)),
      },
    ]),
  );
  NEIGHBOURS.set(graph, index);
  return index;
};

/** The pages a page links to and the pages that link to it, in the order of the sidebar. */
export const neighboursOf = (graph: DocsGraph, id: string): DocsGraphNeighbours =>
  neighbourIndex(graph).get(id) ?? NO_NEIGHBOURS;
