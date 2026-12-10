import { forceLayout } from "@tanstack/charts/network/force";
import { neighboursOf, type DocsGraph, type DocsGraphNode } from "./graph";

// Where each page of the graph sits: a force-directed layout, as Fumadocs' Graph View draws its
// graph (a link force, a many-body force and a collision force over d3-force), settled at once by
// TanStack Charts' `forceLayout` instead of moving on the screen. D3 starts every simulation from the
// same places and draws its jiggle from a fixed-seed generator, so the same graph always lands in the
// same places: a prerendered page, a test and a reader's browser agree.

/** A page with its place on the plane and how many links touch it. */
export interface PlacedNode extends DocsGraphNode {
  readonly x: number;
  readonly y: number;
  /** The links from and to the page. */
  readonly degree: number;
}

/** A link with the places of its two ends. */
export interface PlacedEdge {
  readonly source: string;
  readonly target: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** The graph laid out: its pages and links with their places, and the span the places cover. */
export interface GraphLayout {
  readonly nodes: readonly PlacedNode[];
  readonly edges: readonly PlacedEdge[];
  readonly xDomain: readonly [number, number];
  readonly yDomain: readonly [number, number];
}

/** How far apart two linked pages sit, and the room each page's label keeps around it. */
const LINK_DISTANCE = 70;
const LABEL_ROOM = 34;
/** How hard every page is drawn toward the middle, on each axis of a square map. */
const PULL = 0.08;

/**
 * The layouts already worked out, per graph and aspect: a map that goes from a phone's width to a
 * desktop's and back, or is shown again, does not run the simulation again.
 */
const LAYOUTS = new WeakMap<DocsGraph, Map<number, GraphLayout>>();

/** Rounds a place to a thousandth, so two machines' last bits of floating point do not differ. */
const settle = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Lays a graph out: 300 ticks of a link, a many-body, a collision and a centring force, with a
 * pull toward the middle that keeps a page no link touches in sight. `aspect` is the width of the
 * box the map is drawn in over its height: the pull is weaker along the box's longer side, so the
 * pages spread along it instead of being squeezed together when the map is stretched to fit. The
 * same graph and aspect give the same places on every run.
 */
export const layoutGraph = (graph: DocsGraph, aspect = 1): GraphLayout => {
  const byAspect = LAYOUTS.get(graph) ?? new Map<number, GraphLayout>();
  LAYOUTS.set(graph, byAspect);
  const known = byAspect.get(aspect);
  if (known !== undefined) return known;
  const layout = settleLayout(graph, aspect);
  byAspect.set(aspect, layout);
  return layout;
};

const settleLayout = (graph: DocsGraph, aspect: number): GraphLayout => {
  const degreeOf = (id: string): number => {
    const { outgoing, incoming } = neighboursOf(graph, id);
    return outgoing.length + incoming.length;
  };
  const settled = forceLayout(
    graph.nodes.map((node) => ({ ...node, degree: degreeOf(node.id) })),
    graph.edges.map((edge) => ({ ...edge })),
    {
      nodeKey: "id",
      source: "source",
      target: "target",
      iterations: 300,
      domainPadding: 0.12,
      forces: [
        { type: "link", distance: LINK_DISTANCE },
        { type: "manyBody", strength: -260 },
        { type: "collide", radius: LABEL_ROOM },
        { type: "x", strength: PULL / Math.sqrt(aspect) },
        { type: "y", strength: PULL * Math.sqrt(aspect) },
        { type: "center" },
      ],
    },
  );
  return {
    nodes: settled.nodes.map((node): PlacedNode => ({
      id: node.id,
      href: node.href,
      label: node.label,
      description: node.description,
      group: node.group,
      degree: node.degree,
      x: settle(node.x),
      y: settle(node.y),
    })),
    edges: settled.links.map((edge): PlacedEdge => ({
      source: edge.sourceKey,
      target: edge.targetKey,
      x1: settle(edge.x1),
      y1: settle(edge.y1),
      x2: settle(edge.x2),
      y2: settle(edge.y2),
    })),
    xDomain: [settle(settled.xDomain[0]), settle(settled.xDomain[1])],
    yDomain: [settle(settled.yDomain[0]), settle(settled.yDomain[1])],
  };
};
