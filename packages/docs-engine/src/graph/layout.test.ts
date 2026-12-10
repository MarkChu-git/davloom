import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { tinyContent, tinyNav } from "../site/fixture";
import { buildDocsGraph, type DocsGraph } from "./graph";
import { layoutGraph, type GraphLayout } from "./layout";

// Where the pages of the map sit: the same graph always lands in the same places, every page and
// link is placed where its ends are, and the shape follows the box it is laid out for.

const TINY = buildDocsGraph(tinyNav, tinyContent.sourceOf, "en");

const span = ([from, to]: readonly [number, number]) => to - from;

/** A graph of `size` pages with the given links between them, by index. */
const graphOf = (size: number, links: readonly (readonly [number, number])[]): DocsGraph => ({
  nodes: Array.from({ length: size }, (_, index) => ({
    id: `p${index}`,
    href: `/docs/p${index}`,
    label: `Page ${index}`,
    description: `The page numbered ${index}.`,
    group: "",
  })),
  edges: links
    .filter(([source, target]) => source !== target)
    .map(([source, target]) => ({ source: `p${source}`, target: `p${target}` })),
});

const RANDOM_GRAPH = fc.integer({ min: 1, max: 14 }).chain((size) =>
  fc
    .uniqueArray(fc.tuple(fc.nat(size - 1), fc.nat(size - 1)), {
      maxLength: 24,
      selector: ([a, b]) => `${a}-${b}`,
    })
    .map((links) => graphOf(size, links)),
);

const expectConsistent = (graph: DocsGraph, layout: GraphLayout) => {
  expect(layout.nodes.map((node) => node.id)).toEqual(graph.nodes.map((node) => node.id));
  expect(layout.edges.map((edge) => [edge.source, edge.target])).toEqual(
    graph.edges.map((edge) => [edge.source, edge.target]),
  );
  const at = new Map(layout.nodes.map((node) => [node.id, node]));
  for (const edge of layout.edges) {
    expect([edge.x1, edge.y1]).toEqual([at.get(edge.source)?.x, at.get(edge.source)?.y]);
    expect([edge.x2, edge.y2]).toEqual([at.get(edge.target)?.x, at.get(edge.target)?.y]);
  }
  for (const node of layout.nodes) {
    expect(Number.isFinite(node.x) && Number.isFinite(node.y)).toBe(true);
    expect(node.x).toBeGreaterThanOrEqual(layout.xDomain[0]);
    expect(node.x).toBeLessThanOrEqual(layout.xDomain[1]);
    expect(node.y).toBeGreaterThanOrEqual(layout.yDomain[0]);
    expect(node.y).toBeLessThanOrEqual(layout.yDomain[1]);
    const touching = graph.edges.filter(
      (edge) => edge.source === node.id || edge.target === node.id,
    ).length;
    expect(node.degree).toBe(touching);
  }
};

describe("layoutGraph", () => {
  it("places the tiny site's pages in the same places every time", () => {
    const first = layoutGraph(TINY, 2);
    expect(layoutGraph(TINY, 2)).toEqual(first);
    // The places themselves, so a change in the forces or in TanStack Charts shows up here.
    expect(first.nodes.map((node) => [node.label, node.degree])).toEqual([
      ["Home", 2],
      ["Install", 2],
      ["Usage", 2],
      ["Configuration", 2],
      ["FAQ", 0],
    ]);
    expect(first.nodes.map((node) => [node.x, node.y])).toMatchInlineSnapshot(`
      [
        [
          75.914,
          -16.909,
        ],
        [
          -15.16,
          20.207,
        ],
        [
          12.653,
          -41.837,
        ],
        [
          48.101,
          45.135,
        ],
        [
          -121.508,
          -6.594,
        ],
      ]
    `);
    expect([first.xDomain, first.yDomain]).toMatchInlineSnapshot(`
      [
        [
          -145.199,
          99.605,
        ],
        [
          -52.274,
          55.571,
        ],
      ]
    `);
  });

  it("keeps a page's words and address", () => {
    const layout = layoutGraph(TINY);
    expect(
      layout.nodes.map(({ id, href, label, description, group }) => ({
        id,
        href,
        label,
        description,
        group,
      })),
    ).toEqual(TINY.nodes);
  });

  it("lays out any graph the same way twice, with every page and link where its ends are", () => {
    fc.assert(
      fc.property(RANDOM_GRAPH, fc.constantFrom(0.55, 1, 2), (graph, aspect) => {
        const layout = layoutGraph(graph, aspect);
        // A copy is another graph: laid out afresh, it lands in the same places.
        expect(layoutGraph(structuredClone(graph), aspect)).toEqual(layout);
        expectConsistent(graph, layout);
      }),
      { numRuns: 40 },
    );
  });

  it("lays out a graph with no pages, and one with no links", () => {
    const empty = layoutGraph({ nodes: [], edges: [] });
    expect(empty.nodes).toEqual([]);
    expect(empty.edges).toEqual([]);
    expectConsistent(graphOf(3, []), layoutGraph(graphOf(3, [])));
  });

  it("spreads the pages along the longer side of the box", () => {
    const graph = graphOf(12, [
      [0, 1],
      [1, 2],
      [2, 3],
      [4, 5],
      [6, 7],
      [8, 0],
    ]);
    for (const layout of [layoutGraph(graph, 2), layoutGraph(TINY, 2)]) {
      expect(span(layout.xDomain)).toBeGreaterThan(span(layout.yDomain));
    }
    for (const layout of [layoutGraph(graph, 0.55), layoutGraph(TINY, 0.55)]) {
      expect(span(layout.yDomain)).toBeGreaterThan(span(layout.xDomain));
    }
  });

  it("works a graph's layout out once for each shape of box", () => {
    const graph = graphOf(5, [
      [0, 1],
      [1, 2],
    ]);
    const wide = layoutGraph(graph, 2);
    expect(layoutGraph(graph, 2)).toBe(wide);
    const narrow = layoutGraph(graph, 0.55);
    expect(narrow).not.toBe(wide);
    expect(layoutGraph(graph, 0.55)).toBe(narrow);
    expect(layoutGraph(graph, 2)).toBe(wide);
  });

  it("does not change the graph it is given", () => {
    const graph = graphOf(4, [
      [0, 1],
      [2, 3],
    ]);
    const before = structuredClone(graph);
    layoutGraph(graph);
    expect(graph).toEqual(before);
  });
});
