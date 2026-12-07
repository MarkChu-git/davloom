import { Graph as Dagre, layout } from "@dagrejs/dagre";
import type { EdgeLabel, GraphLabel, NodeLabel } from "@dagrejs/dagre";
import type { Graph, RankDir, Shape, Tone } from "./dot";

/**
 * Where a diagram's boxes and lines go. It has to give the same answer in a Worker that prerenders
 * the page and in the browser that hydrates it, with no DOM to measure text in, so text is measured
 * by an estimate: one width for every narrow character, twice that for the wide ones.
 */

/** Font sizes, in the user units of the SVG: they equal CSS pixels at the natural size. */
export const NODE_FONT = 14;
export const EDGE_FONT = 12;
export const CLUSTER_FONT = 12;

export const NODE_LINE = 18;
export const EDGE_LINE = 15;

/** One narrow character is this many ems wide. Geist averages a little less than that. */
const EM_PER_UNIT = 0.53;

/** The space around the drawing, so that strokes at its border are not cut. */
export const MARGIN = 10;
/** Room that a cluster's label takes at its left edge. */
const CLUSTER_LABEL_INSET = 12;
/** How far the middle of a cluster's title lies from the edge of the box. */
const CLUSTER_LABEL_ROW = 16;
/** The height of the cap of a cylinder. */
export const CAP = 6;

const NODE_SEP = 32;
const RANK_SEP = 56;
const EDGE_SEP = 20;
const LABEL_OFFSET = 10;

export interface Point {
  x: number;
  y: number;
}

export interface LaidNode {
  id: string;
  /** The label split into the lines to draw. */
  lines: string[];
  shape: Shape;
  filled: boolean;
  dashed: boolean;
  tone?: Tone;
  url?: string;
  /** The center of the box. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** How far the middle of the text lies below the center of the box. */
  textDy: number;
}

export interface LaidCluster {
  id: string;
  /** The title, drawn at the corner of the box that no line or box covers. */
  label?: { text: string; x: number; y: number; anchor: "start" | "end" };
  /** The center of the box. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0 for a cluster at the top level. Outer clusters come first, so they are drawn first. */
  depth: number;
}

export interface LaidEdge {
  from: string;
  to: string;
  /** The line, from the border of `from` to the border of `to`. */
  points: Point[];
  dashed: boolean;
  tone?: Tone;
  /** Whether the line ends in an arrowhead. */
  arrow: boolean;
  label?: { lines: string[]; x: number; y: number; width: number; height: number };
}

export interface Layout {
  width: number;
  height: number;
  rankdir: RankDir;
  nodes: LaidNode[];
  clusters: LaidCluster[];
  edges: LaidEdge[];
  /** The diagram in words, for the readers who cannot see it: what it holds and what joins what. */
  description: string;
}

/** Characters that take two cells: CJK, Hangul, full-width forms and emoji. */
const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;

/** Characters that add to the one before them and take no room of their own. */
const COMBINING = /^(?:\p{M}|\u200b|\u200d)$/u;

/** The width of one line of text at `fontSize`: CJK and full-width characters count double. */
export const measureText = (text: string, fontSize: number): number => {
  let units = 0;
  for (const char of text) {
    if (!COMBINING.test(char)) units += WIDE.test(char) ? 2 : 1;
  }
  return units * EM_PER_UNIT * fontSize;
};

const widest = (lines: string[], fontSize: number): number =>
  Math.max(...lines.map((line) => measureText(line, fontSize)));

/** The size of a node's box and where its text sits in it. */
const sizeNode = (
  shape: Shape,
  lines: string[],
): { width: number; height: number; textDy: number } => {
  const text = widest(lines, NODE_FONT);
  const block = lines.length * NODE_LINE;
  let width: number;
  let height: number;
  let textDy = 0;
  if (shape === "ellipse") {
    width = 1.3 * (text + 16);
    height = 1.3 * (block + 12);
  } else if (shape === "diamond") {
    width = 1.9 * (text + 12);
    height = 1.9 * (block + 8);
  } else if (shape === "cylinder") {
    width = text + 32;
    height = block + 20 + 3 * CAP;
    textDy = CAP / 2;
  } else if (shape === "plaintext") {
    width = text + 8;
    height = block + 8;
  } else {
    width = text + 32;
    height = block + 20;
  }
  return { width: Math.max(width, 48), height: Math.max(height, 36), textDy };
};

/** How far a node's outline reaches at `t` of its half width, as a share of its half height. */
const reachAt = (shape: Shape, t: number): number =>
  shape === "ellipse" ? Math.sqrt(1 - t * t) : shape === "diamond" ? 1 - t : 1;

/**
 * Where a line that comes from `toward` meets the outline of `node`. A line that runs along the
 * flow and lies over the node meets it head on; any other line meets it where the ray from the
 * node's center toward `toward` leaves it.
 */
const outline = (node: LaidNode, toward: Point, alongY: boolean): Point => {
  const dx = toward.x - node.x;
  const dy = toward.y - node.y;
  const rx = node.width / 2;
  const ry = node.height / 2;
  // `across` is the offset on the axis the flow does not run along, `along` the one it does.
  const t = alongY ? Math.abs(dx) / rx : Math.abs(dy) / ry;
  if (t < 1) {
    const side = (alongY ? dy : dx) < 0 ? -1 : 1;
    return alongY
      ? { x: toward.x, y: node.y + side * ry * reachAt(node.shape, t) }
      : { x: node.x + side * rx * reachAt(node.shape, t), y: toward.y };
  }
  const reach =
    node.shape === "ellipse"
      ? Math.hypot(dx / rx, dy / ry)
      : node.shape === "diamond"
        ? Math.abs(dx) / rx + Math.abs(dy) / ry
        : Math.max(Math.abs(dx) / rx, Math.abs(dy) / ry);
  return { x: node.x + dx / reach, y: node.y + dy / reach };
};

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const boxOf = (box: { x: number; y: number; width: number; height: number }): Rect => ({
  left: box.x - box.width / 2,
  top: box.y - box.height / 2,
  right: box.x + box.width / 2,
  bottom: box.y + box.height / 2,
});

const overlaps = (a: Rect, b: Rect): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Whether the segment from `a` to `b` passes through `rect`, found by walking along it. */
const segmentTouches = (a: Point, b: Point, rect: Rect): boolean => {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
  for (let i = 0; i <= steps; i += 1) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const y = a.y + ((b.y - a.y) * i) / steps;
    if (x > rect.left && x < rect.right && y > rect.top && y < rect.bottom) return true;
  }
  return false;
};

/** The title goes to the first corner that nothing but the cluster's own background covers. */
export const placeLabel = (
  box: LaidCluster,
  text: string,
  covered: (rect: Rect) => boolean,
): NonNullable<LaidCluster["label"]> => {
  const { left, top, right, bottom } = boxOf(box);
  const width = measureText(text, CLUSTER_FONT);
  const topLeft = {
    text,
    x: left + CLUSTER_LABEL_INSET,
    y: top + CLUSTER_LABEL_ROW,
    anchor: "start",
  } as const;
  const corners = [
    topLeft,
    { text, x: right - CLUSTER_LABEL_INSET, y: top + CLUSTER_LABEL_ROW, anchor: "end" },
    { text, x: left + CLUSTER_LABEL_INSET, y: bottom - CLUSTER_LABEL_ROW, anchor: "start" },
    { text, x: right - CLUSTER_LABEL_INSET, y: bottom - CLUSTER_LABEL_ROW, anchor: "end" },
  ] as const;
  const free = corners.find((corner) => {
    const from = corner.anchor === "start" ? corner.x : corner.x - width;
    return !covered({
      left: from - 2,
      right: from + width + 2,
      top: corner.y - CLUSTER_FONT / 2 - 2,
      bottom: corner.y + CLUSTER_FONT / 2 + 2,
    });
  });
  return free ?? topLeft;
};

/** Dagre gives a node, a cluster or an edge label it laid out a position; it types it as optional. */
export const positionOf = (placed: { x?: number; y?: number }): Point => ({
  x: placed.x ?? 0,
  y: placed.y ?? 0,
});

/**
 * Join the route that dagre found for an edge to the outlines of its nodes: dagre stops at the box
 * of a node, and a round or pointed node has to be met where it ends. A route of fewer than two
 * points has no direction to meet an outline along and stays as it is.
 */
export const clipRoute = (
  route: Point[] | undefined,
  source: LaidNode,
  target: LaidNode,
  alongY: boolean,
): Point[] => {
  const points = route ?? [];
  const [first, second] = points;
  const last = points.at(-1);
  const beforeLast = points.at(-2);
  if (
    first === undefined ||
    second === undefined ||
    last === undefined ||
    beforeLast === undefined
  ) {
    return points;
  }
  return [
    outline(source, second, alongY),
    ...points.slice(1, -1),
    outline(target, beforeLast, alongY),
  ];
};

/** The diagram in words: its nodes, then one phrase for each edge. */
const describe = (
  nodes: LaidNode[],
  edges: { source: LaidNode; target: LaidNode; lines: string[] | undefined }[],
  directed: boolean,
): string => {
  const text = (node: LaidNode): string => node.lines.join(" ");
  const held = `Nodes: ${nodes.map(text).join("; ")}.`;
  if (edges.length === 0) return held;
  const joined = edges.map(
    ({ source, target, lines }) =>
      `${text(source)} ${directed ? "to" : "linked to"} ${text(target)}${
        lines === undefined ? "" : ` (${lines.join(" ")})`
      }`,
  );
  return `${held} Connections: ${joined.join("; ")}.`;
};

const round = (value: number): number => Math.round(value * 100) / 100;

/** Lay out a graph. The same graph always gives the same layout. */
export const layoutGraph = (graph: Graph): Layout => {
  const dagre = new Dagre<GraphLabel, NodeLabel, EdgeLabel>({ compound: true, multigraph: true });
  dagre.setGraph({
    rankdir: graph.rankdir,
    nodesep: NODE_SEP,
    ranksep: RANK_SEP,
    edgesep: EDGE_SEP,
    marginx: 0,
    marginy: 0,
  });

  // A cluster with nothing in it is not drawn, as in Graphviz.
  const filled = new Set<string>();
  const clusterOf = new Map(graph.clusters.map((cluster) => [cluster.id, cluster]));
  for (const node of graph.nodes) {
    for (let id = node.cluster; id !== undefined; id = clusterOf.get(id)?.parent) filled.add(id);
  }
  const clusters = graph.clusters.filter((cluster) => filled.has(cluster.id));
  const depthOf = (id: string): number => {
    const parent = clusterOf.get(id)?.parent;
    return parent === undefined ? 0 : depthOf(parent) + 1;
  };

  // Names are prefixed so that a node and a cluster of the same name stay apart.
  for (const cluster of clusters) dagre.setNode(`c:${cluster.id}`, { width: 0, height: 0 });
  for (const cluster of clusters) {
    if (cluster.parent !== undefined) dagre.setParent(`c:${cluster.id}`, `c:${cluster.parent}`);
  }
  const laidNodes = new Map<string, LaidNode>();
  for (const node of graph.nodes) {
    const lines = node.label.split("\n");
    const size = sizeNode(node.shape, lines);
    dagre.setNode(`n:${node.id}`, { width: size.width, height: size.height });
    if (node.cluster !== undefined) dagre.setParent(`n:${node.id}`, `c:${node.cluster}`);
    laidNodes.set(node.id, {
      id: node.id,
      lines,
      shape: node.shape,
      filled: node.filled,
      dashed: node.dashed,
      ...(node.tone === undefined ? {} : { tone: node.tone }),
      ...(node.url === undefined ? {} : { url: node.url }),
      x: 0,
      y: 0,
      ...size,
    });
  }
  // An edge that names a node the graph does not have cannot be drawn.
  const edges = graph.edges.flatMap((edge, index) => {
    const source = laidNodes.get(edge.from);
    const target = laidNodes.get(edge.to);
    if (source === undefined || target === undefined) return [];
    const lines = edge.label?.split("\n");
    const label =
      lines === undefined
        ? undefined
        : { lines, width: widest(lines, EDGE_FONT) + 8, height: lines.length * EDGE_LINE + 4 };
    return [{ edge, name: String(index), source, target, label }];
  });
  for (const { edge, name, label } of edges) {
    dagre.setEdge(
      `n:${edge.from}`,
      `n:${edge.to}`,
      label === undefined
        ? {}
        : { width: label.width, height: label.height, labelpos: "r", labeloffset: LABEL_OFFSET },
      name,
    );
  }

  layout(dagre);

  for (const [id, node] of laidNodes) Object.assign(node, positionOf(dagre.node(`n:${id}`)));
  const laidClusters: LaidCluster[] = clusters.map((cluster) => {
    const placed = dagre.node(`c:${cluster.id}`);
    // A label wider than what the cluster holds widens the box around its center.
    const room =
      cluster.label === undefined
        ? 0
        : measureText(cluster.label, CLUSTER_FONT) + 2 * CLUSTER_LABEL_INSET;
    return {
      id: cluster.id,
      ...positionOf(placed),
      width: Math.max(placed.width, room),
      height: placed.height,
      depth: depthOf(cluster.id),
    };
  });
  laidClusters.sort((a, b) => a.depth - b.depth);

  const alongY = graph.rankdir === "TB" || graph.rankdir === "BT";
  const loops = new Map<string, number>();
  const laidEdges: LaidEdge[] = edges.map(({ edge, name, source, target, label }) => {
    const placed = dagre.edge(`n:${edge.from}`, `n:${edge.to}`, name);
    let points: Point[];
    let labelAt = positionOf(placed);
    if (source === target) {
      // Dagre does not place a loop usefully: draw it out of the right side of the node.
      const nth = loops.get(edge.from) ?? 0;
      loops.set(edge.from, nth + 1);
      const right = source.x + source.width / 2;
      const reach = 24 + 18 * nth;
      points = [
        { x: right, y: source.y - source.height / 4 },
        { x: right + reach, y: source.y - source.height / 4 },
        { x: right + reach, y: source.y + source.height / 4 },
        { x: right, y: source.y + source.height / 4 },
      ];
      labelAt = { x: right + reach + 4 + (label?.width ?? 0) / 2, y: source.y };
    } else {
      points = clipRoute(placed.points, source, target, alongY);
    }
    return {
      from: edge.from,
      to: edge.to,
      points,
      dashed: edge.dashed,
      ...(edge.tone === undefined ? {} : { tone: edge.tone }),
      arrow: graph.directed,
      ...(label === undefined ? {} : { label: { ...label, ...labelAt } }),
    };
  });

  const nodes = [...laidNodes.values()];
  const covered = (rect: Rect, owner: string): boolean =>
    nodes.some((node) => overlaps(rect, boxOf(node))) ||
    laidClusters.some(
      (cluster) => clusterOf.get(cluster.id)?.parent === owner && overlaps(rect, boxOf(cluster)),
    ) ||
    laidEdges.some(
      (edge) =>
        (edge.label !== undefined && overlaps(rect, boxOf(edge.label))) ||
        edge.points.some((point, i) => {
          const next = edge.points[i + 1];
          return next !== undefined && segmentTouches(point, next, rect);
        }),
    );
  for (const box of laidClusters) {
    const text = clusterOf.get(box.id)?.label;
    if (text !== undefined) box.label = placeLabel(box, text, (rect) => covered(rect, box.id));
  }

  // Move everything so that the drawing starts at the margin, whatever dagre or a wide label did.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const include = (x: number, y: number, halfWidth = 0, halfHeight = 0) => {
    minX = Math.min(minX, x - halfWidth);
    minY = Math.min(minY, y - halfHeight);
    maxX = Math.max(maxX, x + halfWidth);
    maxY = Math.max(maxY, y + halfHeight);
  };
  for (const node of nodes) include(node.x, node.y, node.width / 2, node.height / 2);
  for (const cluster of laidClusters) {
    include(cluster.x, cluster.y, cluster.width / 2, cluster.height / 2);
  }
  for (const edge of laidEdges) {
    for (const point of edge.points) include(point.x, point.y);
    if (edge.label !== undefined) {
      include(edge.label.x, edge.label.y, edge.label.width / 2, edge.label.height / 2);
    }
  }
  // An empty graph has nothing to include: it is an empty drawing.
  if (minX === Infinity) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }
  const dx = MARGIN - minX;
  const dy = MARGIN - minY;
  const move = (point: Point): void => {
    point.x = round(point.x + dx);
    point.y = round(point.y + dy);
  };
  for (const item of [...nodes, ...laidClusters]) {
    move(item);
    item.width = round(item.width);
    item.height = round(item.height);
  }
  for (const cluster of laidClusters) {
    if (cluster.label !== undefined) move(cluster.label);
  }
  for (const edge of laidEdges) {
    edge.points.forEach(move);
    if (edge.label !== undefined) {
      move(edge.label);
      edge.label.width = round(edge.label.width);
      edge.label.height = round(edge.label.height);
    }
  }

  return {
    width: round(maxX - minX + 2 * MARGIN),
    height: round(maxY - minY + 2 * MARGIN),
    rankdir: graph.rankdir,
    nodes,
    clusters: laidClusters,
    edges: laidEdges,
    description: describe(
      nodes,
      edges.map(({ source, target, label }) => ({ source, target, lines: label?.lines })),
      graph.directed,
    ),
  };
};

/**
 * The SVG path of a line through `points`: a smooth curve that passes through every point and
 * leaves the first and enters the last along the line's own direction, so an arrowhead at the end
 * points the way the line goes.
 */
export const pathData = (points: Point[]): string => {
  const [first] = points;
  if (first === undefined) return "";
  const parts = [`M${first.x} ${first.y}`];
  points.forEach((p1, i) => {
    const p2 = points[i + 1];
    if (p2 === undefined) return;
    // Past either end of the line, the line's own end stands in for the point that is missing.
    const p0 = points[i - 1] ?? p1;
    const p3 = points[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    parts.push(`C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${p2.x} ${p2.y}`);
  });
  return parts.join("");
};
