import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseDot, SHAPES, type Graph } from "./dot";
import { ARCHITECTURE_DOT } from "./fixtures";
import {
  clipRoute,
  layoutGraph,
  MARGIN,
  measureText,
  NODE_FONT,
  pathData,
  placeLabel,
  positionOf,
  type LaidCluster,
  type LaidNode,
  type Layout,
  type Point,
} from "./layout";

const need = <T>(value: T | null | undefined, what = "value"): T => {
  if (value === null || value === undefined) throw new Error(`missing ${what}`);
  return value;
};

const layoutOf = (source: string): Layout => layoutGraph(parseDot(source));

const node = (layout: Layout, id: string): LaidNode =>
  need(
    layout.nodes.find((candidate) => candidate.id === id),
    `node ${id}`,
  );

const cluster = (layout: Layout, id: string): LaidCluster =>
  need(
    layout.clusters.find((candidate) => candidate.id === id),
    `cluster ${id}`,
  );

const within = (inner: LaidNode | LaidCluster, outer: LaidNode | LaidCluster, slack = 0.01) =>
  inner.x - inner.width / 2 >= outer.x - outer.width / 2 - slack &&
  inner.x + inner.width / 2 <= outer.x + outer.width / 2 + slack &&
  inner.y - inner.height / 2 >= outer.y - outer.height / 2 - slack &&
  inner.y + inner.height / 2 <= outer.y + outer.height / 2 + slack;

const apart = (a: LaidNode, b: LaidNode) =>
  a.x + a.width / 2 <= b.x - b.width / 2 ||
  b.x + b.width / 2 <= a.x - a.width / 2 ||
  a.y + a.height / 2 <= b.y - b.height / 2 ||
  b.y + b.height / 2 <= a.y - a.height / 2;

/** How far `point` lies from the outline of `of`, in outlines: 1 is on it, 0 at the center. */
const reach = (of: LaidNode, point: Point): number => {
  const dx = (point.x - of.x) / (of.width / 2);
  const dy = (point.y - of.y) / (of.height / 2);
  if (of.shape === "ellipse") return Math.hypot(dx, dy);
  if (of.shape === "diamond") return Math.abs(dx) + Math.abs(dy);
  return Math.max(Math.abs(dx), Math.abs(dy));
};

/** What a layout has to be, whatever the graph: whole, inside its frame, and joined at the outlines. */
const expectSound = (layout: Layout, source: string) => {
  expect(Number.isFinite(layout.width) && layout.width >= 2 * MARGIN).toBe(true);
  expect(Number.isFinite(layout.height) && layout.height >= 2 * MARGIN).toBe(true);
  const inside = (x: number, y: number, why: string) => {
    expect(
      x >= -0.01 && x <= layout.width + 0.01 && y >= -0.01 && y <= layout.height + 0.01,
      why,
    ).toBe(true);
  };
  for (const item of [...layout.nodes, ...layout.clusters]) {
    inside(item.x - item.width / 2, item.y - item.height / 2, `${item.id} ${source}`);
    inside(item.x + item.width / 2, item.y + item.height / 2, `${item.id} ${source}`);
  }
  for (const box of layout.clusters) {
    if (box.label !== undefined) inside(box.label.x, box.label.y, `title ${source}`);
  }
  for (const edge of layout.edges) {
    expect(edge.points.length).toBeGreaterThanOrEqual(2);
    for (const point of edge.points) inside(point.x, point.y, `${edge.from}-${edge.to} ${source}`);
    if (edge.label !== undefined) {
      inside(edge.label.x - edge.label.width / 2, edge.label.y - edge.label.height / 2, "label");
      inside(edge.label.x + edge.label.width / 2, edge.label.y + edge.label.height / 2, "label");
    }
    if (edge.from === edge.to) continue;
    const first = need(edge.points[0]);
    const last = need(edge.points.at(-1));
    expect(Math.abs(reach(node(layout, edge.from), first) - 1), `start ${source}`).toBeLessThan(
      0.02,
    );
    expect(Math.abs(reach(node(layout, edge.to), last) - 1), `end ${source}`).toBeLessThan(0.02);
  }
  for (const [index, a] of layout.nodes.entries()) {
    for (const b of layout.nodes.slice(index + 1)) {
      expect(apart(a, b), `${a.id} and ${b.id} overlap in ${source}`).toBe(true);
    }
  }
};

const yOf = (layout: Layout, id: string): number => node(layout, id).y;

const rightmost = (points: Point[]): number => Math.max(...points.map((p) => p.x));

/** Which parts of a cluster a stand-in for the rest of the drawing covers. */
const coversTop = (rect: Rect): boolean => rect.top < 100;
const coversLeft = (rect: Rect): boolean => rect.left < 100;
const coversTopAndLeft = (rect: Rect): boolean => rect.top < 100 || rect.left < 100;

const chain = (rankdir: string) => layoutOf(`digraph { rankdir=${rankdir}; a -> b -> c }`);

const sizeOf = (attributes: string, label = "Some text") =>
  node(layoutOf(`digraph { a [label="${label}", ${attributes}] }`), "a");

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const BOX: LaidCluster = { id: "c", x: 100, y: 100, width: 200, height: 100, depth: 0 };

describe("measuring text", () => {
  it.each([
    ["", 0],
    ["a", 1],
    ["abcdef", 6],
    ["漢字", 4],
    ["ＡＢ", 4],
    ["한글", 4],
    ["あ", 2],
    ["a漢b", 4],
    ["é", 1],
    ["👍", 2],
    ["\u{20000}", 2],
    ["…", 1],
  ])("counts %j as %s narrow characters", (text, units) => {
    expect(measureText(text, 10)).toBeCloseTo(measureText("a", 10) * units, 10);
  });

  it("grows with the font size, in a line", () => {
    expect(measureText("abc", 28)).toBeCloseTo(2 * measureText("abc", 14), 10);
  });
});

describe("the layout of the architecture of Davloom", () => {
  const layout = layoutOf(ARCHITECTURE_DOT);

  it("is sound", () => {
    expectSound(layout, "architecture");
  });

  it("holds every node, edge and cluster of the graph", () => {
    expect(layout.nodes.map((n) => n.id).toSorted()).toEqual([
      "api",
      "auth",
      "authpkg",
      "browser",
      "clients",
      "core",
      "database",
      "dav",
      "engine",
      "laws",
      "storage",
    ]);
    expect(layout.edges).toHaveLength(10);
    expect(layout.clusters.map((c) => c.id).toSorted()).toEqual([
      "cluster_adapters",
      "cluster_app",
    ]);
    expect(layout.rankdir).toBe("TB");
  });

  it("puts a node inside the cluster that holds it, and no other node inside a cluster", () => {
    for (const [id, home] of [
      ["dav", "cluster_app"],
      ["api", "cluster_app"],
      ["auth", "cluster_app"],
      ["storage", "cluster_adapters"],
      ["database", "cluster_adapters"],
      ["authpkg", "cluster_adapters"],
    ] as const) {
      expect(within(node(layout, id), cluster(layout, home)), id).toBe(true);
    }
    for (const id of ["clients", "browser", "engine", "core", "laws"]) {
      for (const c of layout.clusters) expect(within(node(layout, id), c), id).toBe(false);
    }
  });

  it("flows from top to bottom", () => {
    expect(yOf(layout, "clients")).toBeLessThan(yOf(layout, "dav"));
    expect(yOf(layout, "dav")).toBeLessThan(yOf(layout, "engine"));
    expect(yOf(layout, "engine")).toBeLessThan(yOf(layout, "core"));
    expect(yOf(layout, "core")).toBeLessThan(yOf(layout, "laws"));
    expect(yOf(layout, "core")).toBeLessThan(yOf(layout, "storage"));
  });

  it("gives each edge label room next to its line, not on it", () => {
    const labelled = layout.edges.flatMap((edge) =>
      edge.label === undefined ? [] : [{ edge, label: edge.label }],
    );
    expect(labelled).toHaveLength(2);
    for (const { edge, label } of labelled) {
      const left = label.x - label.width / 2;
      const clear = edge.points.every(
        (p) => p.y < label.y - label.height / 2 || p.y > label.y + label.height / 2 || p.x < left,
      );
      expect(clear).toBe(true);
      expect(label.width).toBeGreaterThan(measureText(need(label.lines[0]), 12));
    }
  });

  it("titles each cluster at a corner no line crosses", () => {
    // The dashed line from the browser to Better Auth runs through the top left of the first.
    expect(cluster(layout, "cluster_app").label).toMatchObject({
      text: "apps/api (Elysia)",
      anchor: "end",
    });
    expect(cluster(layout, "cluster_adapters").label).toMatchObject({
      text: "Adapters",
      anchor: "start",
    });
  });

  it("is described in words, for the readers who cannot see it", () => {
    expect(layout.description).toContain("Nodes: Clients Finder, rclone, …; Browser Dashboard;");
    expect(layout.description).toContain("Connections: Clients Finder, rclone, … to /dav/* WebDAV");
    expect(layout.description).toContain("packages/core Mounts, key scopes, services (Effect) to");
    expect(layout.description).toContain("(decides with)");
  });

  it("draws outer clusters before inner ones", () => {
    const nested = layoutOf(
      "digraph { subgraph cluster_b { subgraph cluster_c { c } } subgraph cluster_a { a } }",
    );
    expect(nested.clusters.map((c) => [c.id, c.depth])).toEqual([
      ["cluster_b", 0],
      ["cluster_a", 0],
      ["cluster_c", 1],
    ]);
  });

  it("is the same each time it is asked for", () => {
    const again = layoutOf(ARCHITECTURE_DOT);
    expect(JSON.stringify(again)).toBe(JSON.stringify(layout));
    expect(again).toEqual(layout);
    // And what a second parse of the same text gives is not shared with the first.
    expect(again.nodes[0]).not.toBe(layout.nodes[0]);
  });
});

describe("the direction of a layout", () => {
  it.each([
    ["TB", "y", 1],
    ["BT", "y", -1],
    ["LR", "x", 1],
    ["RL", "x", -1],
  ] as const)("%s runs along %s in direction %i", (rankdir, axis, sign) => {
    const layout = chain(rankdir);
    const along = (id: string) => node(layout, id)[axis];
    expect(sign * (along("b") - along("a"))).toBeGreaterThan(0);
    expect(sign * (along("c") - along("b"))).toBeGreaterThan(0);
    const across = axis === "x" ? "y" : "x";
    expect(node(layout, "a")[across]).toBeCloseTo(node(layout, "c")[across], 1);
    expectSound(layout, rankdir);
    // The arrow arrives head on: the last segment of a line runs along the flow.
    const points = need(layout.edges[0]).points;
    const last = need(points.at(-1));
    const before = need(points.at(-2));
    expect(sign * (last[axis] - before[axis])).toBeGreaterThan(0);
  });

  it("makes a wide diagram of LR and a tall one of TB", () => {
    const source = "a -> b -> c -> d";
    const tb = layoutOf(`digraph { rankdir=TB; ${source} }`);
    const lr = layoutOf(`digraph { rankdir=LR; ${source} }`);
    expect(tb.height).toBeGreaterThan(tb.width);
    expect(lr.width).toBeGreaterThan(lr.height);
  });
});

describe("the size of a node", () => {
  it("grows with its text, line by line", () => {
    const one = sizeOf("shape=box");
    const two = sizeOf("shape=box", "Some text\\nand more");
    const wide = sizeOf("shape=box", "Some text that is a good deal longer");
    expect(two.height).toBeGreaterThan(one.height);
    expect(two.lines).toEqual(["Some text", "and more"]);
    expect(wide.width).toBeGreaterThan(one.width);
    expect(wide.height).toBe(one.height);
    expect(one.width).toBeGreaterThan(measureText("Some text", NODE_FONT));
  });

  it("is never smaller than a minimum, and counts wide characters twice", () => {
    expect(sizeOf("shape=plaintext", "a")).toMatchObject({ width: 48, height: 36 });
    expect(sizeOf("shape=box", "ああああ").width).toBeGreaterThan(
      sizeOf("shape=box", "aaaa").width,
    );
  });

  it("makes room for the text inside a round or pointed shape", () => {
    const box = sizeOf("shape=box");
    expect(sizeOf("shape=ellipse").width).toBeGreaterThan(box.width);
    expect(sizeOf("shape=diamond").width).toBeGreaterThan(sizeOf("shape=ellipse").width);
    expect(sizeOf("shape=plaintext").width).toBeLessThan(box.width);
  });

  it("lowers the text of a cylinder below its top", () => {
    expect(sizeOf("shape=cylinder").textDy).toBeGreaterThan(0);
    expect(sizeOf("shape=box").textDy).toBe(0);
  });

  it("carries what the renderer needs from the graph", () => {
    const [a] = layoutOf(
      'digraph { a [style="filled,dashed", color=accent, URL="/x", shape=diamond] }',
    ).nodes;
    expect(a).toMatchObject({
      filled: true,
      dashed: true,
      tone: "accent",
      url: "/x",
      shape: "diamond",
    });
  });
});

describe("clusters", () => {
  it("leaves out a cluster with nothing in it, and one that holds only such clusters", () => {
    const layout = layoutOf(
      'digraph { a; subgraph cluster_x { label="x"; subgraph cluster_y { label="y" } } subgraph cluster_z { z } }',
    );
    expect(layout.clusters.map((c) => c.id)).toEqual(["cluster_z"]);
  });

  it("keeps a cluster of nodes that are nested two deep inside both clusters", () => {
    const layout = layoutOf("digraph { subgraph cluster_a { subgraph cluster_b { b } } }");
    expect(within(cluster(layout, "cluster_b"), cluster(layout, "cluster_a"))).toBe(true);
    expect(within(node(layout, "b"), cluster(layout, "cluster_b"))).toBe(true);
    expect(cluster(layout, "cluster_b").width).toBeLessThan(cluster(layout, "cluster_a").width);
    expectSound(layout, "nested");
  });

  it("is not confused by a node and a cluster of the same name", () => {
    const layout = layoutOf('digraph { subgraph "cluster_a" { a } cluster_a -> a }');
    expect(layout.nodes.map((n) => n.id).toSorted()).toEqual(["a", "cluster_a"]);
    expect(layout.clusters.map((c) => c.id)).toEqual(["cluster_a"]);
  });

  it("widens a cluster for a title wider than what it holds", () => {
    const title = "A title that is far longer than the one small box inside it";
    const layout = layoutOf(`digraph { subgraph cluster_a { label="${title}"; a } }`);
    expect(cluster(layout, "cluster_a").width).toBeGreaterThanOrEqual(measureText(title, 12) + 24);
    expectSound(layout, "wide title");
  });

  it("titles at the top left when nothing is in the way", () => {
    const layout = layoutOf('digraph { subgraph cluster_a { label="T"; a } }');
    const box = cluster(layout, "cluster_a");
    expect(box.label).toMatchObject({ text: "T", anchor: "start" });
    expect(need(box.label).x - (box.x - box.width / 2)).toBe(12);
    expect(need(box.label).y).toBeLessThan(box.y - box.height / 2 + 24);
  });

  it("titles a nested cluster away from the cluster inside it", () => {
    const layout = layoutOf(
      'digraph { subgraph cluster_a { label="Outer"; subgraph cluster_b { label="Inner"; b } a } }',
    );
    expect(cluster(layout, "cluster_a").label).toBeDefined();
    expect(cluster(layout, "cluster_b").label).toBeDefined();
    expectSound(layout, "outer and inner");
  });

  it("titles at the first corner that is free, and at the top left when none is", () => {
    expect(placeLabel(BOX, "T", coversTop)).toMatchObject({ x: 12, y: 134, anchor: "start" });
    expect(placeLabel(BOX, "T", coversLeft)).toMatchObject({ x: 188, y: 66, anchor: "end" });
    expect(placeLabel(BOX, "T", coversTopAndLeft)).toMatchObject({ x: 188, y: 134, anchor: "end" });
    expect(placeLabel(BOX, "T", () => true)).toMatchObject({ x: 12, y: 66, anchor: "start" });
  });

  it("avoids a label of an edge too", () => {
    const layout = layoutOf(
      'digraph { subgraph cluster_a { label="Group"; a -> b [label="a long label on the line"]; c -> d } }',
    );
    expectSound(layout, "edge label");
  });
});

describe("edges", () => {
  it("meets a round or pointed node at its outline, not at its box", () => {
    const layout = layoutOf(
      "digraph { a [shape=ellipse]; b [shape=diamond]; c [shape=cylinder]; d [shape=plaintext]; a -> b; a -> c; b -> d; c -> d; a -> d; d -> a }",
    );
    expectSound(layout, "outlines");
    const toDiamond = need(need(layout.edges[0]).points.at(-1));
    const b = node(layout, "b");
    expect(reach(b, toDiamond)).toBeCloseTo(1, 1);
  });

  it("arrives straight when the line is over the node, and slanted when it comes from the side", () => {
    const layout = layoutOf(
      'digraph { c [label="a considerably wide target node"]; a -> c; b -> c; d -> c; e -> c; f -> c; g -> c }',
    );
    expectSound(layout, "fan in");
    const straight = layout.edges.filter((edge) => {
      const last = need(edge.points.at(-1));
      const before = need(edge.points.at(-2));
      return Math.abs(last.x - before.x) < 0.01;
    });
    expect(straight.length).toBeGreaterThan(0);
    expect(straight.length).toBeLessThan(layout.edges.length);
  });

  it("gives parallel edges lines of their own", () => {
    const layout = layoutOf("digraph { a -> b; a -> b; a -> b }");
    const paths = new Set(layout.edges.map((edge) => pathData(edge.points)));
    expect(paths.size).toBe(3);
    expectSound(layout, "parallel");
  });

  it("draws a loop out of the right side of its node, and the next loop around it", () => {
    const layout = layoutOf('digraph { a -> a [label="again"]; a -> a; a -> b }');
    const a = node(layout, "a");
    const first = need(layout.edges[0]);
    const second = need(layout.edges[1]);
    expect(first.points).toHaveLength(4);
    for (const point of first.points) expect(point.x).toBeGreaterThanOrEqual(a.x + a.width / 2);
    expect(rightmost(second.points)).toBeGreaterThan(rightmost(first.points));
    expect(need(first.label).x).toBeGreaterThan(rightmost(first.points));
    expect(second.label).toBeUndefined();
    expectSound(layout, "loops");
  });

  it("keeps what the renderer needs of an edge", () => {
    const layout = layoutOf('digraph { a -> b [style=dashed, color=danger, label="x\\ny"] }');
    expect(layout.edges[0]).toMatchObject({
      from: "a",
      to: "b",
      dashed: true,
      tone: "danger",
      arrow: true,
      label: { lines: ["x", "y"] },
    });
    expect(need(layout.edges[0]?.label).height).toBeGreaterThan(30);
    expect(layoutOf("graph { a -- b }").edges[0]?.arrow).toBe(false);
  });

  it("leaves out an edge that names a node the graph does not have", () => {
    const graph: Graph = {
      ...parseDot("digraph { a -> b }"),
      edges: [
        { from: "a", to: "b", dashed: false },
        { from: "a", to: "nothing", dashed: false },
        { from: "nothing", to: "b", dashed: false },
      ],
    };
    const layout = layoutGraph(graph);
    expect(layout.edges.map((edge) => `${edge.from}>${edge.to}`)).toEqual(["a>b"]);
    expect(layout.nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect(layout.description).toBe("Nodes: a; b. Connections: a to b.");
  });
});

describe("the route of an edge", () => {
  const a = need(layoutOf("digraph { a [shape=box] }").nodes[0]);
  const b = { ...a, id: "b", x: a.x, y: a.y + 200 };

  it("starts and ends on the outlines of its nodes, keeping the points between", () => {
    const route = [
      { x: a.x, y: a.y + 30 },
      { x: a.x, y: a.y + 100 },
      { x: a.x, y: a.y + 170 },
    ];
    const clipped = clipRoute(route, a, b, true);
    expect(clipped).toHaveLength(3);
    expect(clipped[1]).toEqual(route[1]);
    expect(clipped[0]?.y).toBeCloseTo(a.y + a.height / 2, 5);
    expect(clipped[2]?.y).toBeCloseTo(b.y - b.height / 2, 5);
  });

  it("is left as it is when it has no direction", () => {
    expect(clipRoute(undefined, a, b, true)).toEqual([]);
    expect(clipRoute([], a, b, true)).toEqual([]);
    const lone = [{ x: 1, y: 2 }];
    expect(clipRoute(lone, a, b, false)).toEqual(lone);
  });

  it("reads the position dagre gives, and a missing one as the origin", () => {
    expect(positionOf({ x: 3, y: 4 })).toEqual({ x: 3, y: 4 });
    expect(positionOf({})).toEqual({ x: 0, y: 0 });
  });
});

describe("a graph with nothing in it", () => {
  it("is a drawing of its margins", () => {
    expect(layoutOf("digraph {}")).toEqual({
      width: 2 * MARGIN,
      height: 2 * MARGIN,
      rankdir: "TB",
      nodes: [],
      clusters: [],
      edges: [],
      description: "Nodes: .",
    });
  });

  it("starts a single node at the margin", () => {
    const layout = layoutOf("digraph { a }");
    const a = node(layout, "a");
    expect(a.x - a.width / 2).toBeCloseTo(MARGIN, 5);
    expect(a.y - a.height / 2).toBeCloseTo(MARGIN, 5);
    expect(layout.width).toBeCloseTo(a.width + 2 * MARGIN, 5);
  });
});

describe("the description of a layout", () => {
  it("lists the nodes, and what joins what, with the labels of nodes and edges", () => {
    expect(
      layoutOf('digraph { a [label="Alpha\\nOne"]; a -> b [label="goes to\\nb"]; c }').description,
    ).toBe("Nodes: Alpha One; b; c. Connections: Alpha One to b (goes to b).");
  });

  it("says linked to in a graph that is not directed, and leaves out the connections of none", () => {
    expect(layoutOf("graph { a -- b }").description).toBe(
      "Nodes: a; b. Connections: a linked to b.",
    );
    expect(layoutOf("digraph { a; b }").description).toBe("Nodes: a; b.");
  });
});

describe("the path of a line", () => {
  it.each([
    ["no point", [], ""],
    ["one point", [{ x: 1, y: 2 }], "M1 2"],
    [
      "two points",
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ],
      "M0 0C1.67 0 8.33 0 10 0",
    ],
  ])("is right for %s", (_name, points, path) => {
    expect(pathData(points)).toBe(path);
  });

  it("passes through every point, in order, and ends on the last", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 20 },
      { x: 30, y: 20 },
      { x: 40, y: 50 },
    ];
    const path = pathData(points);
    expect(path.startsWith("M0 0")).toBe(true);
    expect(path.match(/C/g)).toHaveLength(3);
    for (const point of points.slice(1)) expect(path).toContain(` ${point.x} ${point.y}`);
    expect(path.endsWith("40 50")).toBe(true);
  });
});

interface Model {
  rankdir: string;
  nodes: { shape: string; label: string; cluster: number | undefined }[];
  edges: { from: number; to: number; label: string | undefined; dashed: boolean }[];
  directed: boolean;
  nest: boolean;
}

const model: fc.Arbitrary<Model> = fc.record({
  rankdir: fc.constantFrom("TB", "LR", "BT", "RL"),
  nodes: fc.array(
    fc.record({
      shape: fc.constantFrom(...SHAPES),
      label: fc.constantFrom("a", "Some label", "two\\nlines", "日本語のラベル", "x".repeat(30)),
      cluster: fc.constantFrom(undefined, 0, 1, 2),
    }),
    { minLength: 1, maxLength: 7 },
  ),
  edges: fc.array(
    fc.record({
      from: fc.nat(6),
      to: fc.nat(6),
      label: fc.constantFrom(undefined, "lbl", "a longer label\\nof two lines"),
      dashed: fc.boolean(),
    }),
    { maxLength: 12 },
  ),
  directed: fc.boolean(),
  nest: fc.boolean(),
});

const sourceOf = (m: Model): string => {
  const arrow = m.directed ? "->" : "--";
  const id = (index: number) => `n${index % m.nodes.length}`;
  const lines = [`${m.directed ? "digraph" : "graph"} {`, `rankdir=${m.rankdir}`];
  const members = (c: number) =>
    m.nodes.flatMap((n, i) =>
      n.cluster === c ? [`n${i} [shape=${n.shape}, label="${n.label}"]`] : [],
    );
  // Either three clusters side by side, or each one inside the one before it.
  const body = (c: number): string =>
    `subgraph cluster_${c} { label="Cluster ${c}"\n${members(c).join("\n")}\n${m.nest && c < 2 ? body(c + 1) : ""} }`;
  if (m.nest) lines.push(body(0));
  else for (const c of [0, 1, 2]) lines.push(body(c));
  for (const [i, n] of m.nodes.entries()) {
    lines.push(`n${i} [shape=${n.shape}, label="${n.label}"]`);
  }
  for (const e of m.edges) {
    const label = e.label === undefined ? "" : `, label="${e.label}"`;
    lines.push(
      `${id(e.from)} ${arrow} ${id(e.to)} [style=${e.dashed ? "dashed" : "solid"}${label}]`,
    );
  }
  lines.push("}");
  return lines.join("\n");
};

describe("any graph", () => {
  // 400 layouts take one to three seconds, and more than the usual five on a busy machine.
  it("lays out soundly, the same way twice", { timeout: 30_000 }, () => {
    fc.assert(
      fc.property(model, (m) => {
        const source = sourceOf(m);
        const layout = layoutOf(source);
        expectSound(layout, source);
        expect(JSON.stringify(layoutOf(source))).toBe(JSON.stringify(layout));
      }),
      { numRuns: 200 },
    );
  });
});
