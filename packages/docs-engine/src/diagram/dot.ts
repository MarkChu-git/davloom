/**
 * A parser for a subset of Graphviz DOT, the language of the documentation's diagrams. It is pure:
 * no IO, no DOM, nothing but the source in and a `Graph` or a `DotError` out. Anything the subset
 * does not draw is an error with its line and column, because a diagram that silently drops part of
 * what its author wrote is worse than one that says why it cannot be drawn.
 *
 * Accepted: `graph` and `digraph`, `rankdir`, `label`, node statements, edge statements and chains
 * (`->` in a digraph, `--` in a graph), `node [...]` and `edge [...]` defaults, nested
 * `subgraph cluster_x { ... }`, plain subgraphs as scopes for defaults, quoted and unquoted ids,
 * and `//`, `#` and block comments. Attributes the subset does not know are ignored, as Graphviz
 * ignores the ones a layout does not use; a known attribute with a value outside the subset is an
 * error.
 */

export const RANKDIRS = ["TB", "LR", "BT", "RL"] as const;
export type RankDir = (typeof RANKDIRS)[number];

export const SHAPES = ["box", "ellipse", "diamond", "plaintext", "cylinder"] as const;
export type Shape = (typeof SHAPES)[number];

/** The only colors a diagram may name: each maps to a design token in the renderer. */
export const TONES = ["accent", "success", "warning", "danger", "muted"] as const;
export type Tone = (typeof TONES)[number];

const STYLES = ["filled", "dashed", "solid", "rounded"] as const;

/** URL schemes a node may link to. Relative links and `#` fragments have no scheme. */
const URL_SCHEMES = ["http", "https", "mailto"];

/** How deep subgraphs may nest: arbitrary text must not exhaust the stack of the parser. */
export const MAX_DEPTH = 32;

export interface DotNode {
  id: string;
  /** The text to draw, with `\n` already turned into a line break. */
  label: string;
  shape: Shape;
  filled: boolean;
  dashed: boolean;
  tone?: Tone;
  url?: string;
  /** The innermost cluster that holds the node. */
  cluster?: string;
}

export interface DotEdge {
  from: string;
  to: string;
  label?: string;
  dashed: boolean;
  tone?: Tone;
}

export interface DotCluster {
  id: string;
  label?: string;
  /** The cluster this one is nested in. */
  parent?: string;
}

export interface Graph {
  directed: boolean;
  name?: string;
  /** The `label` of the graph: it names the diagram for assistive technology. */
  label?: string;
  rankdir: RankDir;
  nodes: DotNode[];
  edges: DotEdge[];
  clusters: DotCluster[];
}

/** What is wrong with the source and where, counted from 1. */
export class DotError extends Error {
  readonly line: number;
  readonly column: number;

  constructor(message: string, line: number, column: number) {
    super(message);
    this.name = "DotError";
    this.line = line;
    this.column = column;
  }

  /** The message as a reader sees it: with its position first. */
  describe(): string {
    return `Line ${this.line}, column ${this.column}: ${this.message}`;
  }
}

type Token =
  | { kind: "id"; value: string; quoted: boolean; at: number }
  | { kind: "punct"; value: string; at: number }
  | { kind: "eof"; value: ""; at: number };

const WORD = /[A-Za-z_\u0080-￿][A-Za-z0-9_\u0080-￿]*/y;
const NUMERAL = /-?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)/y;

/** Where `index` is in `source`, as a line and a column counted from 1. */
const locate = (source: string, index: number): { line: number; column: number } => {
  const before = source.slice(0, index);
  const line = before.split("\n").length;
  return { line, column: index - (before.lastIndexOf("\n") + 1) + 1 };
};

const failAt = (source: string, index: number, message: string): never => {
  const { line, column } = locate(source, index);
  throw new DotError(message, line, column);
};

/** What a quoted id makes of the character after a backslash; any other escape stays as written. */
const ESCAPES: Record<string, string> = {
  n: "\n",
  l: "\n",
  r: "\n",
  '"': '"',
  "\\": "\\",
  "\n": "",
};

const tokenize = (source: string): Token[] => {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const char = source.charAt(i);
    const next = source.charAt(i + 1);
    if (/\s/.test(char)) {
      i += 1;
    } else if (char === "#" || (char === "/" && next === "/")) {
      const end = source.indexOf("\n", i);
      i = end < 0 ? source.length : end;
    } else if (char === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) failAt(source, i, "This comment is never closed");
      i = end + 2;
    } else if (char === '"') {
      const start = i;
      let value = "";
      i += 1;
      for (;;) {
        if (i >= source.length) failAt(source, start, "This string is never closed");
        const c = source.charAt(i);
        if (c === '"') break;
        if (c === "\\" && i + 1 < source.length) {
          const escaped = source.charAt(i + 1);
          value += ESCAPES[escaped] ?? `\\${escaped}`;
          i += 2;
        } else {
          value += c;
          i += 1;
        }
      }
      i += 1;
      tokens.push({ kind: "id", value, quoted: true, at: start });
    } else if (char === "-" && (next === ">" || next === "-")) {
      tokens.push({ kind: "punct", value: `-${next}`, at: i });
      i += 2;
    } else if ("{}[];,=".includes(char)) {
      tokens.push({ kind: "punct", value: char, at: i });
      i += 1;
    } else {
      WORD.lastIndex = i;
      NUMERAL.lastIndex = i;
      const match = WORD.exec(source) ?? NUMERAL.exec(source);
      if (match === null) {
        failAt(
          source,
          i,
          char === "<"
            ? "HTML labels are not supported; use a quoted label"
            : char === ":"
              ? "Ports are not supported"
              : `Unexpected character ${JSON.stringify(char)}`,
        );
      } else {
        tokens.push({ kind: "id", value: match[0], quoted: false, at: i });
        i += match[0].length;
      }
    }
  }
  return tokens;
};

interface NodeAttrs {
  label?: string;
  shape?: Shape;
  filled?: boolean;
  dashed?: boolean;
  tone?: Tone;
  url?: string;
}

/** A node as the parser holds it until the end: what was said of it, and the cluster it is in. */
interface NodeEntry {
  attrs: NodeAttrs;
  cluster?: string;
}

interface EdgeAttrs {
  label?: string;
  dashed?: boolean;
  tone?: Tone;
}

/** What the statements of a body see: the defaults they inherit and the cluster they sit in. */
type Scope = {
  nodeDefaults: NodeAttrs;
  edgeDefaults: EdgeAttrs;
} & (
  | { kind: "root"; cluster?: undefined }
  /** A subgraph that is no cluster: it holds defaults, and nodes of the cluster around it. */
  | { kind: "plain"; cluster?: DotCluster }
  /** The body of a cluster: `label` in it is the label of the cluster. */
  | { kind: "cluster"; cluster: DotCluster }
);

interface Pair {
  key: string;
  value: Token & { kind: "id" };
}

const isWord = (token: Token, word: string): boolean =>
  token.kind === "id" && !token.quoted && token.value.toLowerCase() === word;

const isPunct = (token: Token, value: string): boolean =>
  token.kind === "punct" && token.value === value;

const found = (token: Token): string =>
  token.kind === "eof" ? "the end of the source" : `'${token.value}'`;

class Parser {
  private readonly tokens: Token[];
  private readonly end: Token;
  private position = 0;
  private directed = true;
  private depth = 0;
  private readonly graph: Graph = {
    directed: true,
    rankdir: "TB",
    nodes: [],
    edges: [],
    clusters: [],
  };
  private readonly nodes = new Map<string, NodeEntry>();
  private readonly clusters = new Map<string, DotCluster>();

  constructor(private readonly source: string) {
    this.tokens = tokenize(source);
    this.end = { kind: "eof", value: "", at: source.length };
  }

  private fail(token: Token, message: string): never {
    return failAt(this.source, token.at, message);
  }

  private peek(): Token {
    return this.tokens[this.position] ?? this.end;
  }

  private take(): Token {
    const token = this.peek();
    if (token.kind !== "eof") this.position += 1;
    return token;
  }

  private expect(value: string): Token {
    const token = this.peek();
    if (!isPunct(token, value)) this.fail(token, `Expected '${value}' but found ${found(token)}`);
    return this.take();
  }

  private expectId(what: string): Token & { kind: "id" } {
    const token = this.take();
    if (token.kind !== "id") this.fail(token, `Expected ${what} but found ${found(token)}`);
    return token;
  }

  parse(): Graph {
    const header = this.take();
    if (isWord(header, "digraph")) this.directed = true;
    else if (isWord(header, "graph")) this.directed = false;
    else this.fail(header, "A diagram starts with 'digraph' or 'graph'");
    this.graph.directed = this.directed;
    if (this.peek().kind === "id") this.graph.name = this.take().value;
    this.expect("{");
    this.body({ kind: "root", nodeDefaults: {}, edgeDefaults: {} });
    const rest = this.peek();
    if (rest.kind !== "eof") this.fail(rest, "Nothing may follow the closing '}'");
    this.graph.nodes = [...this.nodes].map(([id, { attrs, cluster }]) => ({
      id,
      label: attrs.label ?? id,
      shape: attrs.shape ?? "box",
      filled: attrs.filled ?? false,
      dashed: attrs.dashed ?? false,
      ...(attrs.tone === undefined ? {} : { tone: attrs.tone }),
      ...(attrs.url === undefined ? {} : { url: attrs.url }),
      ...(cluster === undefined ? {} : { cluster }),
    }));
    this.graph.clusters = [...this.clusters.values()];
    return this.graph;
  }

  /** Statements up to and including the closing brace. */
  private body(scope: Scope): void {
    for (;;) {
      const token = this.peek();
      if (token.kind === "eof") this.fail(token, "Expected '}' before the end of the source");
      if (isPunct(token, "}")) {
        this.take();
        return;
      }
      if (isPunct(token, ";")) this.take();
      else this.statement(scope);
    }
  }

  private statement(scope: Scope): void {
    const token = this.peek();
    for (const keyword of ["graph", "node", "edge"] as const) {
      if (isWord(token, keyword)) {
        this.take();
        if (!isPunct(this.peek(), "[")) this.fail(this.peek(), `Expected '[' after '${keyword}'`);
        for (const pair of this.attributeLists()) this.applyDefault(scope, keyword, pair);
        return;
      }
    }
    if (isWord(token, "subgraph") || isPunct(token, "{")) {
      this.subgraph(scope);
      return;
    }
    const id = this.expectId("a statement");
    if (isPunct(this.peek(), "=")) {
      this.take();
      this.applyGraph(scope, { key: id.value, value: this.expectId("a value") });
      return;
    }
    this.nodeOrEdge(scope, id);
  }

  private nodeOrEdge(scope: Scope, first: Token & { kind: "id" }): void {
    const operator = this.directed ? "->" : "--";
    const wrong = this.directed ? "--" : "->";
    const head = this.touchNode(scope, first.value);
    // The nodes after the first, in the order of the chain.
    const targets: string[] = [];
    for (;;) {
      const token = this.peek();
      if (isPunct(token, wrong)) {
        this.fail(
          token,
          `'${wrong}' is for ${this.directed ? "undirected" : "directed"} graphs; this one uses '${operator}'`,
        );
      }
      if (!isPunct(token, operator)) break;
      this.take();
      const target = this.peek();
      if (isWord(target, "subgraph") || isPunct(target, "{")) {
        this.fail(target, "A subgraph cannot be the end of an edge");
      }
      const next = this.expectId("a node after the edge");
      this.touchNode(scope, next.value);
      targets.push(next.value);
    }
    const pairs = this.attributeLists();
    if (targets.length === 0) {
      for (const pair of pairs) this.applyNode(head.attrs, pair);
      return;
    }
    const attrs: EdgeAttrs = { ...scope.edgeDefaults };
    for (const pair of pairs) this.applyEdge(attrs, pair);
    let from = first.value;
    for (const to of targets) {
      this.graph.edges.push({
        from,
        to,
        dashed: attrs.dashed ?? false,
        ...(attrs.label === undefined ? {} : { label: attrs.label }),
        ...(attrs.tone === undefined ? {} : { tone: attrs.tone }),
      });
      from = to;
    }
  }

  /** The node `id`: created with the defaults of the scope, and placed in its cluster. */
  private touchNode(scope: Scope, id: string): NodeEntry {
    const node = this.nodes.get(id) ?? { attrs: { ...scope.nodeDefaults } };
    this.nodes.set(id, node);
    node.cluster ??= scope.cluster?.id;
    return node;
  }

  private subgraph(scope: Scope): void {
    const keyword = this.peek();
    let name: string | undefined;
    if (isWord(keyword, "subgraph")) {
      this.take();
      if (this.peek().kind === "id") name = this.take().value;
    }
    const open = this.expect("{");
    if (this.depth >= MAX_DEPTH) this.fail(open, "Subgraphs are nested too deeply");
    const defaults = {
      nodeDefaults: { ...scope.nodeDefaults },
      edgeDefaults: { ...scope.edgeDefaults },
    };
    let child: Scope = {
      ...defaults,
      kind: "plain",
      ...(scope.cluster === undefined ? {} : { cluster: scope.cluster }),
    };
    if (name?.startsWith("cluster")) {
      const cluster = this.clusters.get(name) ?? {
        id: name,
        ...(scope.cluster === undefined ? {} : { parent: scope.cluster.id }),
      };
      this.clusters.set(name, cluster);
      child = { ...defaults, kind: "cluster", cluster };
    }
    this.depth += 1;
    this.body(child);
    this.depth -= 1;
    const after = this.peek();
    if (isPunct(after, this.directed ? "->" : "--")) {
      this.fail(after, "A subgraph cannot be the start of an edge");
    }
  }

  /** Zero or more `[key=value, ...]` lists, read as one list of pairs. */
  private attributeLists(): Pair[] {
    const pairs: Pair[] = [];
    while (isPunct(this.peek(), "[")) {
      this.take();
      while (!isPunct(this.peek(), "]")) {
        const key = this.expectId("an attribute name");
        this.expect("=");
        pairs.push({ key: key.value, value: this.expectId("an attribute value") });
        if (isPunct(this.peek(), ",") || isPunct(this.peek(), ";")) this.take();
      }
      this.take();
    }
    return pairs;
  }

  private applyDefault(scope: Scope, keyword: "graph" | "node" | "edge", pair: Pair): void {
    if (keyword === "graph") this.applyGraph(scope, pair);
    else if (keyword === "node") this.applyNode(scope.nodeDefaults, pair);
    else this.applyEdge(scope.edgeDefaults, pair);
  }

  private applyGraph(scope: Scope, { key, value }: Pair): void {
    if (key === "label") {
      if (scope.kind === "root") this.graph.label = value.value;
      else if (scope.kind === "cluster") scope.cluster.label = value.value;
    } else if (key === "rankdir" && scope.kind === "root") {
      const rankdir = RANKDIRS.find((known) => known === value.value);
      if (rankdir === undefined) {
        this.fail(value, `Unsupported rankdir '${value.value}' (use ${RANKDIRS.join(", ")})`);
      } else {
        this.graph.rankdir = rankdir;
      }
    }
  }

  private applyNode(attrs: NodeAttrs, { key, value }: Pair): void {
    if (key === "label") attrs.label = value.value;
    else if (key === "shape") {
      const shape = SHAPES.find((known) => known === value.value);
      if (shape === undefined) {
        this.fail(value, `Unsupported shape '${value.value}' (use ${SHAPES.join(", ")})`);
      } else {
        attrs.shape = shape;
      }
    } else if (key === "style") Object.assign(attrs, this.style(value));
    else if (key === "color") attrs.tone = this.tone(value) ?? attrs.tone;
    else if (key === "URL" || key === "href") attrs.url = this.url(value);
  }

  private applyEdge(attrs: EdgeAttrs, { key, value }: Pair): void {
    if (key === "label") attrs.label = value.value;
    else if (key === "style") attrs.dashed = this.style(value).dashed;
    else if (key === "color") attrs.tone = this.tone(value) ?? attrs.tone;
  }

  private style(value: Token & { kind: "id" }): { filled: boolean; dashed: boolean } {
    const words = value.value.split(/[\s,]+/).filter((word) => word !== "");
    for (const word of words) {
      if (!STYLES.some((known) => known === word)) {
        this.fail(value, `Unsupported style '${word}' (use ${STYLES.join(", ")})`);
      }
    }
    return { filled: words.includes("filled"), dashed: words.includes("dashed") };
  }

  /** A color names a tone or is ignored: the renderer draws in the colors of the theme only. */
  private tone(value: Token & { kind: "id" }): Tone | undefined {
    return TONES.find((known) => known === value.value);
  }

  /** A link goes to a page of the host or to http, https or mail; never to script. */
  private url(value: Token & { kind: "id" }): string {
    const url = value.value;
    // Browsers drop spaces and control characters inside a URL, so "java\tscript:" is a script.
    if (url.split("").some((char) => char <= " " || char === "\u007f")) {
      this.fail(value, "A URL may not contain spaces or control characters");
    }
    const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(url)?.[1];
    if (scheme !== undefined && !URL_SCHEMES.includes(scheme.toLowerCase())) {
      this.fail(value, `A URL may not use '${scheme}:' (use ${URL_SCHEMES.join(", ")} or a path)`);
    }
    return url;
  }
}

/** Parse the DOT subset into a graph, or throw a `DotError`. */
export const parseDot = (source: string): Graph =>
  new Parser(source.replace(/\r\n?/g, "\n")).parse();
