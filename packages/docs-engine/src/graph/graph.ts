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

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;

/** The columns of a line's indentation, a tab reaching the next multiple of four. */
const indentOf = (line: string): number => {
  let columns = 0;
  for (const character of line) {
    if (character === " ") columns += 1;
    else if (character === "\t") columns += 4 - (columns % 4);
    else break;
  }
  return columns;
};

/** Comment marks, as an opening and the closing that ends it. */
const COMMENTS = [
  ["<!--", "-->"],
  ["{/*", "*/}"],
] as const;

/**
 * Cuts the comments out of one line: `open` is the closing mark of a comment the line starts in, if
 * any. Returns what the line shows and the closing mark of a comment still open at its end. Each
 * search starts where the last one ended, so a line is read once.
 */
const withoutComments = (
  line: string,
  open: string | undefined,
): { shown: string; open: string | undefined } => {
  let shown = "";
  let at = 0;
  let closing = open;
  // Where each opening mark comes next, searched again only once the reading has passed it, so a
  // line with many comments of one kind and none of the other is still read once.
  const ahead = COMMENTS.map((comment) => ({ comment, start: -2 }));
  while (at < line.length) {
    if (closing !== undefined) {
      const end = line.indexOf(closing, at);
      if (end === -1) return { shown, open: closing };
      at = end + closing.length;
      closing = undefined;
      continue;
    }
    let next: { start: number; end: number; close: string } | undefined;
    for (const mark of ahead) {
      const [opening, close] = mark.comment;
      if (mark.start !== -1 && mark.start < at) mark.start = line.indexOf(opening, at);
      if (mark.start !== -1 && (next === undefined || mark.start < next.start))
        next = { start: mark.start, end: mark.start + opening.length, close };
    }
    if (next === undefined) break;
    shown += line.slice(at, next.start);
    at = next.end;
    closing = next.close;
  }
  return { shown: shown + line.slice(at), open: closing };
};

/**
 * The Markdown as a reader sees its links: the lines of fenced and of indented code blocks are
 * empty, and so are HTML comments (`<!-- -->`) and MDX comments (`{/* *\/}`), also across lines.
 * Inline code is left for `mapProse`. A line indented four columns is code only after a blank line
 * and outside a list, where it continues an item instead.
 */
export const shownMarkdown = (markdown: string): string => {
  const lines: string[] = [];
  let fence: string | undefined;
  let comment: string | undefined;
  let inList = false;
  let afterBlank = true;
  let inCode = false;
  for (const line of markdown.split("\n")) {
    if (comment === undefined) {
      const mark = FENCE.exec(line)?.[1];
      if (fence !== undefined || mark !== undefined) {
        if (fence === undefined) fence = mark;
        else if (mark?.startsWith(fence) === true) fence = undefined;
        lines.push("");
        afterBlank = false;
        continue;
      }
      if (line.trim() === "") {
        lines.push("");
        afterBlank = true;
        continue;
      }
      const indent = indentOf(line);
      if (indent >= 4 && !inList && (afterBlank || inCode)) {
        inCode = true;
        lines.push("");
        continue;
      }
      inCode = false;
      if (LIST_ITEM.test(line)) inList = true;
      else if (afterBlank && indent < 2) inList = false;
    }
    const { shown, open } = withoutComments(line, comment);
    comment = open;
    lines.push(shown);
    afterBlank = false;
  }
  return lines.join("\n");
};

/**
 * Every destination a page's Markdown links to, in the order they come in: the links a reader sees,
 * not those in code or in a comment.
 */
export const linkDestinations = (markdown: string): string[] => {
  const found: string[] = [];
  mapProse(shownMarkdown(markdown), (piece) => {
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
): SitePage[] => {
  const seen = new Set<string>([page.file]);
  const pages: SitePage[] = [];
  for (const href of linkDestinations(markdown)) {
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
    linkedPages(nav, page, sourceOf(page, locale)).map((target): DocsGraphEdge => ({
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
