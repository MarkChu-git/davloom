import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DotError, MAX_DEPTH, parseDot } from "./dot";
import { ARCHITECTURE_DOT } from "./fixtures";

const failure = (source: string): DotError => {
  try {
    parseDot(source);
  } catch (error) {
    if (error instanceof DotError) return error;
    throw error;
  }
  throw new Error(`expected a DotError for ${JSON.stringify(source)}`);
};

describe("a diagram with a mistake", () => {
  // The position is that of the first character the parser cannot use, counted from 1.
  const cases: [name: string, source: string, line: number, column: number, message: string][] = [
    ["an empty source", "", 1, 1, "A diagram starts with 'digraph' or 'graph'"],
    ["a source of something else", "foo {}", 1, 1, "A diagram starts with 'digraph' or 'graph'"],
    ["a strict graph", "strict graph {}", 1, 1, "A diagram starts with 'digraph' or 'graph'"],
    ["a missing brace", "digraph", 1, 8, "Expected '{' but found the end of the source"],
    ["a body never closed", "digraph {", 1, 10, "Expected '}' before the end of the source"],
    ["text after the graph", "digraph {} x", 1, 12, "Nothing may follow the closing '}'"],
    [
      "an edge with no target",
      "digraph { a -> }",
      1,
      16,
      "Expected a node after the edge but found '}'",
    ],
    [
      "-- in a digraph",
      "digraph { a -- b }",
      1,
      13,
      "'--' is for undirected graphs; this one uses '->'",
    ],
    ["-> in a graph", "graph { a -> b }", 1, 11, "'->' is for directed graphs; this one uses '--'"],
    [
      "an attribute list never closed",
      'digraph { a [label="x" }',
      1,
      24,
      "Expected an attribute name but found '}'",
    ],
    ["an attribute with no value", "digraph { a [label] }", 1, 19, "Expected '=' but found ']'"],
    [
      "an attribute with a missing value",
      "digraph { a [label= ] }",
      1,
      21,
      "Expected an attribute value but found ']'",
    ],
    ["a string never closed", 'digraph { a [label="x] }', 1, 20, "This string is never closed"],
    [
      "a string ending in a backslash",
      'digraph { a [label="x\\',
      1,
      20,
      "This string is never closed",
    ],
    ["a comment never closed", "digraph { /* x }", 1, 11, "This comment is never closed"],
    ["a port", "digraph { a:b }", 1, 12, "Ports are not supported"],
    [
      "an HTML label",
      "digraph { a [label=<b>] }",
      1,
      20,
      "HTML labels are not supported; use a quoted label",
    ],
    [
      "an unknown shape",
      "digraph { a [shape=hexagon] }",
      1,
      20,
      "Unsupported shape 'hexagon' (use box, ellipse, diamond, plaintext, cylinder)",
    ],
    [
      "an unknown style",
      "digraph { a [style=bold] }",
      1,
      20,
      "Unsupported style 'bold' (use filled, dashed, solid, rounded)",
    ],
    [
      "an unknown style in a list",
      'digraph { a -> b [style="dashed,invis"] }',
      1,
      25,
      "Unsupported style 'invis' (use filled, dashed, solid, rounded)",
    ],
    [
      "an unknown rankdir",
      "digraph { rankdir=XX }",
      1,
      19,
      "Unsupported rankdir 'XX' (use TB, LR, BT, RL)",
    ],
    [
      "a rankdir in lower case",
      "digraph { rankdir=lr }",
      1,
      19,
      "Unsupported rankdir 'lr' (use TB, LR, BT, RL)",
    ],
    [
      "a script URL",
      'digraph { a [URL="javascript:alert(1)"] }',
      1,
      18,
      "A URL may not use 'javascript:' (use http, https, mailto or a path)",
    ],
    [
      "a script URL in capitals",
      'digraph { a [href="JAVASCRIPT:alert(1)"] }',
      1,
      19,
      "A URL may not use 'JAVASCRIPT:' (use http, https, mailto or a path)",
    ],
    [
      "a data URL",
      'digraph { a [URL="data:text/html,x"] }',
      1,
      18,
      "A URL may not use 'data:' (use http, https, mailto or a path)",
    ],
    [
      "a URL a browser would read as a script",
      'digraph { a [URL="java\tscript:alert(1)"] }',
      1,
      18,
      "A URL may not contain spaces or control characters",
    ],
    [
      "a URL with a space",
      'digraph { a [URL="a b"] }',
      1,
      18,
      "A URL may not contain spaces or control characters",
    ],
    ["a node keyword with no list", "digraph { node }", 1, 16, "Expected '[' after 'node'"],
    ["an edge keyword with no list", "digraph { edge a }", 1, 16, "Expected '[' after 'edge'"],
    ["an assignment with no value", "digraph { a = }", 1, 15, "Expected a value but found '}'"],
    ["a dash on its own", "digraph { - }", 1, 11, 'Unexpected character "-"'],
    ["a stray bracket", "digraph { ] }", 1, 11, "Expected a statement but found ']'"],
    ["a stray comma", "digraph { a, b }", 1, 12, "Expected a statement but found ','"],
    [
      "a subgraph at the end of an edge",
      "digraph { a -> subgraph { b } }",
      1,
      16,
      "A subgraph cannot be the end of an edge",
    ],
    [
      "a block at the end of an edge",
      "digraph { a -> { b } }",
      1,
      16,
      "A subgraph cannot be the end of an edge",
    ],
    [
      "a subgraph at the start of an edge",
      "digraph { subgraph cluster_a { a } -> b }",
      1,
      36,
      "A subgraph cannot be the start of an edge",
    ],
    [
      "a block at the start of an edge",
      "digraph { { a } -> b }",
      1,
      17,
      "A subgraph cannot be the start of an edge",
    ],
    ["a subgraph with no body", "digraph { subgraph }", 1, 20, "Expected '{' but found '}'"],
    [
      "a mistake on a later line",
      "digraph {\n  a -> b\n  c ->\n}",
      4,
      1,
      "Expected a node after the edge but found '}'",
    ],
    [
      "a mistake after Windows line breaks",
      "digraph {\r\n  a ->\r\n}",
      3,
      1,
      "Expected a node after the edge but found '}'",
    ],
    [
      "a mistake after a line comment",
      "digraph {\n  // note\n  # more\n  a -> \n}",
      5,
      1,
      "Expected a node after the edge but found '}'",
    ],
    [
      "a string with a line break in it",
      'digraph {\n  a [label="one\ntwo\n',
      2,
      12,
      "This string is never closed",
    ],
  ];

  it.each(cases)("%s is refused with its position", (_name, source, line, column, message) => {
    const error = failure(source);
    expect({ line: error.line, column: error.column, message: error.message }).toEqual({
      line,
      column,
      message,
    });
    expect(error.name).toBe("DotError");
    expect(error.describe()).toBe(`Line ${line}, column ${column}: ${message}`);
  });

  it("refuses subgraphs nested deeper than the limit, with the position of the one that is too deep", () => {
    const open = "subgraph { ";
    const source = `digraph { ${open.repeat(MAX_DEPTH + 1)}a ${"} ".repeat(MAX_DEPTH + 1)}}`;
    const error = failure(source);
    expect(error.message).toBe("Subgraphs are nested too deeply");
    expect(error.column).toBe(
      "digraph { ".length + open.length * MAX_DEPTH + "subgraph ".length + 1,
    );
    // Exactly at the limit is fine.
    const fits = `digraph { ${open.repeat(MAX_DEPTH)}a ${"} ".repeat(MAX_DEPTH)}}`;
    expect(parseDot(fits).nodes.map((node) => node.id)).toEqual(["a"]);
  });
});

describe("a valid diagram", () => {
  it("has defaults for everything it leaves out", () => {
    expect(parseDot("digraph {}")).toEqual({
      directed: true,
      rankdir: "TB",
      nodes: [],
      edges: [],
      clusters: [],
    });
  });

  it("takes its name, its direction and its label", () => {
    const graph = parseDot('graph "My graph" { rankdir=LR; label="Hello"; a -- b }');
    expect(graph).toMatchObject({
      directed: false,
      name: "My graph",
      rankdir: "LR",
      label: "Hello",
    });
    expect(graph.edges).toEqual([{ from: "a", to: "b", dashed: false }]);
  });

  it.each(["TB", "LR", "BT", "RL"] as const)("accepts rankdir=%s", (rankdir) => {
    expect(parseDot(`digraph { rankdir=${rankdir} }`).rankdir).toBe(rankdir);
    expect(parseDot(`digraph { graph [rankdir=${rankdir}] }`).rankdir).toBe(rankdir);
  });

  it("reads the keywords in any case, and a quoted keyword as a plain id", () => {
    const graph = parseDot('DiGraph { NODE [shape=diamond]; "node" -> "edge" }');
    expect(graph.nodes.map((node) => [node.id, node.shape])).toEqual([
      ["node", "diamond"],
      ["edge", "diamond"],
    ]);
  });

  it("separates statements by semicolons, line breaks or nothing at all", () => {
    for (const source of [
      "digraph { a; b; a -> b }",
      "digraph {\n a\n b\n a -> b\n}",
      "digraph { a b a->b }",
      "digraph { ;;a;;; b ; a -> b;; }",
    ]) {
      const graph = parseDot(source);
      expect(graph.nodes.map((node) => node.id)).toEqual(["a", "b"]);
      expect(graph.edges).toHaveLength(1);
    }
  });

  it("makes one edge for each link of a chain, with the attributes of the chain", () => {
    const graph = parseDot('digraph { a -> b -> c [label="x", style=dashed, color=danger] }');
    expect(graph.edges).toEqual([
      { from: "a", to: "b", label: "x", dashed: true, tone: "danger" },
      { from: "b", to: "c", label: "x", dashed: true, tone: "danger" },
    ]);
  });

  it("keeps parallel edges and loops", () => {
    const graph = parseDot("digraph { a -> b; a -> b; a -> a }");
    expect(graph.edges.map((edge) => `${edge.from}${edge.to}`)).toEqual(["ab", "ab", "aa"]);
  });

  it("draws no arrowheads in a graph that is not directed", () => {
    expect(parseDot("graph { a -- b -- c }").directed).toBe(false);
  });

  it("knows the attributes of a node", () => {
    const [node] = parseDot(
      'digraph { a [label="A\\nB", shape=cylinder, style="filled, dashed", color=success, URL="/docs/x"] }',
    ).nodes;
    expect(node).toEqual({
      id: "a",
      label: "A\nB",
      shape: "cylinder",
      filled: true,
      dashed: true,
      tone: "success",
      url: "/docs/x",
    });
  });

  it("makes a node of the id and a box of the shape unless told otherwise", () => {
    expect(parseDot("digraph { a }").nodes).toEqual([
      { id: "a", label: "a", shape: "box", filled: false, dashed: false },
    ]);
  });

  it.each(["box", "ellipse", "diamond", "plaintext", "cylinder"] as const)(
    "accepts shape=%s",
    (shape) => {
      expect(parseDot(`digraph { a [shape=${shape}] }`).nodes[0]?.shape).toBe(shape);
    },
  );

  it.each([
    ["filled", true, false],
    ["dashed", false, true],
    ["solid", false, false],
    ["rounded", false, false],
    ["filled,dashed", true, true],
    ["dashed filled", true, true],
    ["", false, false],
  ])("reads style=%j as filled %s and dashed %s", (style, filled, dashed) => {
    const [node] = parseDot(`digraph { a [style="${style}"] }`).nodes;
    expect([node?.filled, node?.dashed]).toEqual([filled, dashed]);
  });

  it("lets a later style replace an earlier one", () => {
    const [node] = parseDot("digraph { a [style=dashed]; a [style=solid] }").nodes;
    expect(node?.dashed).toBe(false);
  });

  it.each(["accent", "success", "warning", "danger", "muted"])("accepts color=%s", (color) => {
    expect(parseDot(`digraph { a [color=${color}] }`).nodes[0]?.tone).toBe(color);
  });

  it.each(["red", "#ff0000", "/blues9/3", "Accent", ""])("ignores color=%j", (color) => {
    const graph = parseDot(
      `digraph { a [color="${color}"]; b [color=accent]; b [color="${color}"]; a -> b [color="${color}"] }`,
    );
    expect(graph.nodes.map((node) => node.tone)).toEqual([undefined, "accent"]);
    expect(graph.edges[0]?.tone).toBeUndefined();
  });

  it("ignores attributes it does not draw", () => {
    const graph = parseDot(
      "digraph { fontsize=12; graph [bgcolor=red]; node [fontname=Arial]; a [width=3, peripheries=2]; a -> b [arrowhead=none, weight=9] }",
    );
    expect(graph.nodes).toHaveLength(2);
    expect(graph.edges).toEqual([{ from: "a", to: "b", dashed: false }]);
  });

  it("separates attributes by commas, semicolons or spaces, and joins several lists", () => {
    const [node] = parseDot(
      "digraph { a [shape=ellipse; label=x][style=dashed color=accent,] }",
    ).nodes;
    expect(node).toMatchObject({ shape: "ellipse", label: "x", dashed: true, tone: "accent" });
    expect(parseDot("digraph { a [] }").nodes).toHaveLength(1);
  });

  it("links to pages, to http, https and mail, and to a place on the page", () => {
    for (const url of [
      "/docs/start",
      "docs/start",
      "#top",
      "https://x.dev/a?b=c",
      "http://x.dev",
      "mailto:a@b.dev",
      "//x.dev/a",
    ]) {
      expect(parseDot(`digraph { a [URL="${url}"] }`).nodes[0]?.url).toBe(url);
    }
    expect(parseDot('digraph { a [href="/x"] }').nodes[0]?.url).toBe("/x");
  });

  it("reads quoted ids, with escapes, and unquoted ones, with numerals and non-ASCII text", () => {
    const graph = parseDot(
      'digraph { "a b" -> 12 -> -3.5 -> .5 -> 7. -> 日本語 -> _x1 -> "q\\"uote\\\\"; "a b" [label="tab\\there"] }',
    );
    expect(graph.nodes.map((node) => node.id)).toEqual([
      "a b",
      "12",
      "-3.5",
      ".5",
      "7.",
      "日本語",
      "_x1",
      'q"uote\\',
    ]);
    expect(graph.nodes[0]?.label).toBe("tab\\there");
  });

  it("turns \\n, \\l and \\r in a label, and a real line break, into line breaks", () => {
    const [node] = parseDot('digraph { a [label="1\\n2\\l3\\r4\n5\\\n6"] }').nodes;
    expect(node?.label).toBe("1\n2\n3\n4\n56");
  });

  it("ignores comments of all three kinds, and keeps what looks like one inside a string", () => {
    const graph = parseDot(
      `// first
      digraph { # second
        /* third
           over two lines */ a [label="// not * /* a # comment"]  // last
        b /* inside */ -> /**/ c
      } // end`,
    );
    expect(graph.nodes.map((node) => node.id)).toEqual(["a", "b", "c"]);
    expect(graph.nodes[0]?.label).toBe("// not * /* a # comment");
  });

  it("applies the defaults of node and edge to what is made after them", () => {
    const graph = parseDot(
      "digraph { a; node [shape=ellipse, color=accent]; edge [style=dashed, color=muted]; b; a -> b; a [label=late]; edge [style=solid]; b -> c [color=success] }",
    );
    expect(graph.nodes.map((node) => [node.id, node.shape, node.tone, node.label])).toEqual([
      ["a", "box", undefined, "late"],
      ["b", "ellipse", "accent", "b"],
      ["c", "ellipse", "accent", "c"],
    ]);
    expect(graph.edges).toEqual([
      { from: "a", to: "b", dashed: true, tone: "muted" },
      { from: "b", to: "c", dashed: false, tone: "success" },
    ]);
  });

  it("gives every node the label of a default", () => {
    const graph = parseDot('digraph { node [label="same"]; a; b [label=own] }');
    expect(graph.nodes.map((node) => node.label)).toEqual(["same", "own"]);
  });

  it("keeps the defaults of a subgraph inside it, and passes the defaults around it down", () => {
    const graph = parseDot(
      "digraph { node [shape=diamond]; subgraph s { node [shape=ellipse]; edge [style=dashed]; a; subgraph { b } a -> b } c; c -> d }",
    );
    expect(graph.nodes.map((node) => [node.id, node.shape])).toEqual([
      ["a", "ellipse"],
      ["b", "ellipse"],
      ["c", "diamond"],
      ["d", "diamond"],
    ]);
    expect(graph.edges.map((edge) => edge.dashed)).toEqual([true, false]);
    expect(graph.clusters).toEqual([]);
  });

  it("makes a cluster of a subgraph named cluster, and only of that", () => {
    const graph = parseDot(
      'digraph { subgraph cluster_a { label="A"; a } subgraph cluster { b } subgraph not_cluster { label="x"; c } subgraph { d } { e } }',
    );
    expect(graph.clusters).toEqual([{ id: "cluster_a", label: "A" }, { id: "cluster" }]);
    expect(graph.nodes.map((node) => [node.id, node.cluster])).toEqual([
      ["a", "cluster_a"],
      ["b", "cluster"],
      ["c", undefined],
      ["d", undefined],
      ["e", undefined],
    ]);
    expect(graph.label).toBeUndefined();
  });

  it("nests clusters, and puts a node in the first cluster that names it", () => {
    const graph = parseDot(
      `digraph {
        x
        subgraph cluster_outer {
          label="Outer"
          a
          subgraph cluster_inner { label="Inner"; b; x; a }
          subgraph plain { c -> d }
          b
        }
        subgraph cluster_other { b; y -> z }
        subgraph cluster_inner { e }
        y [color=accent]
      }`,
    );
    expect(graph.clusters).toEqual([
      { id: "cluster_outer", label: "Outer" },
      { id: "cluster_inner", label: "Inner", parent: "cluster_outer" },
      { id: "cluster_other" },
    ]);
    expect(Object.fromEntries(graph.nodes.map((node) => [node.id, node.cluster]))).toEqual({
      x: "cluster_inner",
      a: "cluster_outer",
      b: "cluster_inner",
      c: "cluster_outer",
      d: "cluster_outer",
      y: "cluster_other",
      z: "cluster_other",
      e: "cluster_inner",
    });
  });

  it("takes label and rankdir of a cluster for the cluster, not for the graph", () => {
    const graph = parseDot(
      'digraph { label="G"; subgraph cluster_a { rankdir=LR; label="A"; graph [label="A2"]; a } }',
    );
    expect(graph.label).toBe("G");
    expect(graph.rankdir).toBe("TB");
    expect(graph.clusters).toEqual([{ id: "cluster_a", label: "A2" }]);
  });

  it("lists nodes in the order they first appear", () => {
    const graph = parseDot("digraph { c -> a; b; a -> b; d }");
    expect(graph.nodes.map((node) => node.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("reads the architecture of Davloom", () => {
    const graph = parseDot(ARCHITECTURE_DOT);
    expect(graph.label).toBe("Davloom architecture");
    expect(graph.nodes).toHaveLength(11);
    expect(graph.edges).toHaveLength(10);
    expect(graph.clusters.map((cluster) => cluster.id)).toEqual([
      "cluster_app",
      "cluster_adapters",
    ]);
    expect(graph.nodes.find((node) => node.id === "core")).toMatchObject({ tone: "accent" });
    expect(graph.nodes.find((node) => node.id === "storage")).toMatchObject({ shape: "cylinder" });
    expect(graph.edges.filter((edge) => edge.dashed)).toHaveLength(1);
  });
});

/** Parse `source`; a mistake must be a DotError that says where it is, inside the text. */
const outcome = (source: string): "graph" | "error" => {
  try {
    parseDot(source);
    return "graph";
  } catch (error) {
    expect(error).toBeInstanceOf(DotError);
    if (error instanceof DotError) {
      expect(Number.isInteger(error.line) && error.line >= 1).toBe(true);
      expect(Number.isInteger(error.column) && error.column >= 1).toBe(true);
      expect(error.line).toBeLessThanOrEqual(source.split(/\r\n?|\n/).length);
    }
    return "error";
  }
};

describe("any text", () => {
  /** Pieces of DOT, put together at random, get much further into the parser than random text. */
  const piece = fc.constantFrom(
    "digraph",
    "graph",
    "subgraph",
    "cluster_a",
    "node",
    "edge",
    "{",
    "}",
    "[",
    "]",
    "->",
    "--",
    ";",
    ",",
    "=",
    ":",
    "a",
    "b",
    "label",
    "shape",
    "style",
    "color",
    "URL",
    "rankdir",
    "box",
    "dashed",
    "LR",
    "accent",
    '"x\\ny"',
    '"/docs"',
    '"',
    "//",
    "/*",
    "*/",
    "#",
    "<",
    "\n",
    "\r\n",
    "12",
    "日本",
  );
  const structured = fc.array(piece, { maxLength: 40 }).map((pieces) => pieces.join(" "));

  it("is a graph or a DotError with a position inside the text, never anything else", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.string({ unit: "binary" }), structured), (source) => {
        outcome(source);
      }),
      { numRuns: 1500 },
    );
  });

  it("gives a graph that is consistent: its edges and clusters name what exists", () => {
    fc.assert(
      fc.property(
        structured.map((body) => `digraph { ${body} }`),
        (source) => {
          if (outcome(source) !== "graph") return;
          const graph = parseDot(source);
          const nodes = new Set(graph.nodes.map((node) => node.id));
          const clusters = new Set(graph.clusters.map((cluster) => cluster.id));
          expect(nodes.size).toBe(graph.nodes.length);
          expect(graph.edges.every((edge) => nodes.has(edge.from) && nodes.has(edge.to))).toBe(
            true,
          );
          expect(
            graph.nodes.every((node) => node.cluster === undefined || clusters.has(node.cluster)),
          ).toBe(true);
          expect(
            graph.clusters.every(
              (cluster) => cluster.parent === undefined || clusters.has(cluster.parent),
            ),
          ).toBe(true);
        },
      ),
      { numRuns: 1500 },
    );
  });

  it("is the same graph each time", () => {
    fc.assert(
      fc.property(structured, (body) => {
        const source = `digraph { ${body} }`;
        const first = outcome(source);
        expect(outcome(source)).toBe(first);
        if (first === "graph") expect(parseDot(source)).toEqual(parseDot(source));
      }),
      { numRuns: 300 },
    );
  });
});
