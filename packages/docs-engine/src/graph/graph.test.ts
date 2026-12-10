import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createDocsContent } from "../content/content";
import { TINY_SOURCES, tinyContent, tinyNav, type TinyLocale } from "../site/fixture";
import { markdownOfMdx } from "../node/mdxMarkdown";
import { mapProse, mapProseLinks } from "../site/nav";
import {
  buildDocsGraph,
  hrefAttributes,
  linkDestinations,
  linkedPages,
  neighboursOf,
  pageOfLink,
  type DocsGraph,
} from "./graph";

// The graph of a site's pages, read from their Markdown: which links are edges and which are not,
// in both languages of the tiny site (site/fixture.ts), with tables for each form a link takes and
// properties over generated pages.

const FILES = tinyNav.pages.map((page) => page.file);
const page = (file: string) => {
  const found = tinyNav.pages.find((candidate) => candidate.file === file);
  if (found === undefined) throw new Error(`no page ${file}`);
  return found;
};

describe("hrefAttributes", () => {
  it.each([
    ['<a href="/docs/a">A</a>', ["/docs/a"]],
    ["<a href='/docs/b'>B</a>", ["/docs/b"]],
    ['href="/docs/c"', ["/docs/c"]],
    ['<Card\n  href="/docs/d"\n  title="D"\n/>', ["/docs/d"]],
    ['<a href="/x">x</a> and <a href="/y">y</a>', ["/x", "/y"]],
    ['<a href="">empty</a>', [""]],
    ['<a data-href="/no">no</a>', []],
    ["<a href=/bare>bare</a>", []],
    ['<a href="/open>never closed', []],
    ['<a href="/one"> then href="/open', ["/one"]],
    ["<a href='mixed\">no'>", ['mixed">no']],
    ["text with no attribute", []],
    ["href=", []],
  ])("reads %j as %j", (text, expected) => {
    expect(hrefAttributes(text)).toEqual(expected);
  });

  it("returns each value as it is between its quotes, for any text", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (before, value) => {
        const clean = value.replaceAll('"', "");
        expect(hrefAttributes(`${before} href="${clean}"`)).toContain(clean);
        for (const found of hrefAttributes(before)) expect(before).toContain(found);
      }),
    );
  });

  it.each([
    ["openings that close one another", ' href="'.repeat(40_000), 20_000],
    ["openings with no closing quote", ` href="${" href=".repeat(40_000)}`, 0],
  ])("reads a long run of %s in time that grows with the text", (_name, text, count) => {
    const started = performance.now();
    expect(hrefAttributes(text)).toHaveLength(count);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("mapProse", () => {
  it("hands over the prose only, not fenced or inline code", () => {
    const seen: string[] = [];
    const text = "a `b` c\n```\nd\n```\ne\n~~~\nf\n~~~";
    expect(
      mapProse(text, (piece) => {
        seen.push(piece);
        return piece.toUpperCase();
      }),
    ).toBe("A `b` C\n```\nd\n```\nE\n~~~\nf\n~~~");
    expect(seen).toEqual(["a ", " c", "e"]);
  });

  it("resolves the links of the prose and leaves those in code", () => {
    expect(mapProseLinks("[a](x) `[b](y)`\n```\n[c](z)\n```", (href) => `/${href}`)).toBe(
      "[a](/x) `[b](y)`\n```\n[c](z)\n```",
    );
  });
});

describe("linkDestinations", () => {
  it.each([
    ["[a](one.md) and [b](two.md#x)", ["one.md", "two.md#x"]],
    ['[a](one.md "Title")', ["one.md"]],
    ["![a picture](pic.png)", ["pic.png"]],
    ["`[code](no.md)` but [yes](yes.md)", ["yes.md"]],
    ["```md\n[fenced](no.md)\n```\n[after](after.md)", ["after.md"]],
    ['<Card href="/docs/a" title="A" />\n[b](b.md)', ["/docs/a", "b.md"]],
    ['```mdx\n<Card href="/docs/no" />\n```', []],
    [
      "[external](https://example.com) [mail](mailto:a@b.c)",
      ["https://example.com", "mailto:a@b.c"],
    ],
    ["no links at all", []],
    // The renderers have no indented code blocks: an indented link is a link a reader follows.
    ["Text.\n\n    [indented](a.md)", ["a.md"]],
    ["Text.\n\n\t[tab-indented](a.md)", ["a.md"]],
    // A comment mark in inline code opens nothing: the links after it stay.
    ["MDX comments start with `{/*` and end later.\n\nSee [writing](writing.md).", ["writing.md"]],
    ["HTML comments start with `<!--`.\n\nSee [writing](writing.md).", ["writing.md"]],
    // A Markdown page shows an HTML comment as text, with its link clickable.
    ["<!-- [shown](a.md) --> [also](b.md)", ["a.md", "b.md"]],
  ])("reads %j as %j", (markdown, expected) => {
    expect(linkDestinations(markdown)).toEqual(expected);
  });

  it("reads the link in the body of a tab of an MDX page, indented as it is", () => {
    const markdown = markdownOfMdx(
      "# Page\n\n<Tabs items={['One']}>\n  <Tab value=\"One\">\n\n    See [x](a.md).\n\n  </Tab>\n</Tabs>\n",
    );
    expect(linkDestinations(markdown)).toEqual(["a.md"]);
  });

  it("reads no link in an MDX comment, which the Markdown of an MDX page leaves out", () => {
    const markdown = markdownOfMdx("# Page\n\n{/* See [hidden](no.md). */}\n\nSee [x](a.md).\n");
    expect(linkDestinations(markdown)).toEqual(["a.md"]);
  });
});

describe("pageOfLink", () => {
  // From content/index.md, whose page is at /docs; install.md is at /docs/install.
  it.each([
    ["install.md", "content/install.md"],
    ["./install.md", "content/install.md"],
    ["install.md#requirements", "content/install.md"],
    ["../docs/usage.md", "docs/usage.md"],
    ["../docs/config.md#options", "docs/config.md"],
    [" faq.md ", "content/faq.md"],
    ["/docs/install", "content/install.md"],
    ["/docs/install/", "content/install.md"],
    ["/docs/install#steps", "content/install.md"],
    ["/docs/install?tab=one#steps", "content/install.md"],
    ["/docs/guide/usage", "docs/usage.md"],
    ["/pt/docs/guide/config", "docs/config.md"],
    ["/docs", "content/index.md"],
    ["/pt/docs", "content/index.md"],
  ])("takes %j to %s", (href, file) => {
    expect(pageOfLink(tinyNav, "content/index.md", href)?.file).toBe(file);
  });

  it.each([
    "#what-it-is",
    "https://tiny.example/docs/install",
    "//cdn.example/x.js",
    "mailto:someone@tiny.example",
    "../src/index.ts",
    "missing.md",
    "../../outside.md",
    "/changelog",
    "/",
    "/pt",
    "/docs/nothing-here",
  ])("takes %j to no page", (href) => {
    expect(pageOfLink(tinyNav, "content/index.md", href)).toBeUndefined();
  });
});

describe("linkedPages", () => {
  it("lists each page once, in the order it first comes in, and never the page itself", () => {
    const from = page("content/index.md");
    const markdown =
      "[me](index.md) [faq](faq.md) [me](/docs) [usage](../docs/usage.md) [faq again](/docs/faq#x) [top](#top)";
    expect(linkedPages(tinyNav, from, markdown).map((linked) => linked.file)).toEqual([
      "content/faq.md",
      "docs/usage.md",
    ]);
  });

  it("reads a link of a component in MDX as a link", () => {
    const from = page("content/faq.md");
    expect(
      linkedPages(tinyNav, from, '<Card href="/docs/install" title="Install" />').map(
        (linked) => linked.file,
      ),
    ).toEqual(["content/install.md"]);
  });
});

describe("buildDocsGraph", () => {
  const EDGES = [
    { source: "content/index.md", target: "content/install.md" },
    { source: "content/index.md", target: "docs/usage.md" },
    { source: "content/install.md", target: "docs/config.md" },
    { source: "docs/usage.md", target: "docs/config.md" },
  ];

  it.each<[TinyLocale, readonly string[], readonly string[], readonly string[]]>([
    [
      "en",
      ["Home", "Install", "Usage", "Configuration", "FAQ"],
      ["/docs", "/docs/install", "/docs/guide/usage", "/docs/guide/config", "/docs/faq"],
      ["Start", "Start", "Guide", "Guide", "More"],
    ],
    [
      "pt-BR",
      ["Início", "Instalar", "Uso", "Configuração", "Perguntas"],
      [
        "/pt/docs",
        "/pt/docs/install",
        "/pt/docs/guide/usage",
        "/pt/docs/guide/config",
        "/pt/docs/faq",
      ],
      ["Começar", "Começar", "Guia", "Guia", "More"],
    ],
  ])(
    "has every page in %s, in the order of the sidebar, and its links",
    (locale, labels, hrefs, groups) => {
      const graph = buildDocsGraph(tinyNav, tinyContent.sourceOf, locale);
      expect(graph.nodes.map((node) => node.id)).toEqual(FILES);
      expect(graph.nodes.map((node) => node.label)).toEqual(labels);
      expect(graph.nodes.map((node) => node.href)).toEqual(hrefs);
      expect(graph.nodes.map((node) => node.group)).toEqual(groups);
      expect(graph.nodes.every((node) => node.description.length > 0)).toBe(true);
      // The links to a section of the same page, to the source code and those in code are not edges.
      expect(graph.edges).toEqual(EDGES);
    },
  );

  it("reads the default language when none is given", () => {
    expect(buildDocsGraph(tinyNav, tinyContent.sourceOf)).toEqual(
      buildDocsGraph(tinyNav, tinyContent.sourceOf, "en"),
    );
  });

  it("names a group the page is in, and none for a page outside every group", () => {
    const graph = buildDocsGraph(
      { ...tinyNav, groupOf: () => undefined },
      tinyContent.sourceOf,
      "en",
    );
    expect(graph.nodes.every((node) => node.group === "")).toBe(true);
  });

  // Pages whose links are generated: every link to a page, written in any of the ways a link to it
  // can be written, is one edge, and nothing else is.
  const FORMS: readonly ((target: string, from: string) => string)[] = [
    (target, from) => {
      // A relative path from the page's file.
      const fromDir = from.split("/").slice(0, -1);
      const toParts = target.split("/");
      const common = fromDir.filter((part, index) => toParts[index] === part).length;
      return [...fromDir.slice(common).map(() => ".."), ...toParts.slice(common)].join("/");
    },
    (target) => tinyNav.docPath(page(target), "en"),
    (target) => `${tinyNav.docPath(page(target), "pt-BR")}#section`,
    (target) => `${tinyNav.docPath(page(target), "en")}/`,
  ];
  const NOISE = ["#top", "https://elsewhere.example/docs", "../src/index.ts", "/changelog"];

  it("has an edge for each page a page links to, however the link is written, and no other", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.array(
            fc.record({
              target: fc.constantFrom(...FILES),
              form: fc.nat(FORMS.length - 1),
              asAttribute: fc.boolean(),
              inCode: fc.boolean(),
            }),
            { maxLength: 6 },
          ),
          { minLength: FILES.length, maxLength: FILES.length },
        ),
        fc.array(fc.constantFrom(...NOISE), { maxLength: 4 }),
        (links, noise) => {
          const sources: Record<string, string> = { ...TINY_SOURCES };
          for (const [index, from] of FILES.entries()) {
            const lines = (links[index] ?? []).map(({ target, form, asAttribute, inCode }) => {
              const href = FORMS[form]?.(target, from) ?? "";
              const written = asAttribute ? `<Card href="${href}" />` : `[link](${href})`;
              return inCode ? `\`${written}\`` : written;
            });
            sources[from] = ["# Page", ...lines, ...noise.map((href) => `[x](${href})`)].join(
              "\n\n",
            );
          }
          const content = createDocsContent(tinyNav, { sources });
          const graph = buildDocsGraph(tinyNav, content.sourceOf, "en");
          const expected = FILES.flatMap((from, index) =>
            [
              ...new Set(
                (links[index] ?? [])
                  .filter((link) => !link.inCode && link.target !== from)
                  .map((link) => link.target),
              ),
            ].map((target) => `${from}->${target}`),
          );
          expect(graph.edges.map((edge) => `${edge.source}->${edge.target}`)).toEqual(expected);
        },
      ),
    );
  });
});

describe("neighboursOf", () => {
  const graph: DocsGraph = buildDocsGraph(tinyNav, tinyContent.sourceOf, "en");

  it.each([
    ["content/index.md", ["content/install.md", "docs/usage.md"], []],
    ["content/install.md", ["docs/config.md"], ["content/index.md"]],
    ["docs/usage.md", ["docs/config.md"], ["content/index.md"]],
    ["docs/config.md", [], ["content/install.md", "docs/usage.md"]],
    ["content/faq.md", [], []],
    ["not/a/page.md", [], []],
  ])("for %s: links to %j, linked from %j", (id, outgoing, incoming) => {
    const found = neighboursOf(graph, id);
    expect(found.outgoing.map((node) => node.id)).toEqual(outgoing);
    expect(found.incoming.map((node) => node.id)).toEqual(incoming);
  });

  it("leaves out an edge to or from no page, and counts a repeated edge once", () => {
    const [a, b] = graph.nodes;
    if (a === undefined || b === undefined) throw new Error("the tiny site has pages");
    const odd: DocsGraph = {
      nodes: [a, b],
      edges: [
        { source: a.id, target: b.id },
        { source: a.id, target: b.id },
        { source: a.id, target: "gone.md" },
        { source: "gone.md", target: b.id },
      ],
    };
    expect(neighboursOf(odd, a.id)).toEqual({ outgoing: [b], incoming: [] });
    expect(neighboursOf(odd, b.id)).toEqual({ outgoing: [], incoming: [a] });
    // Worked out once per graph.
    expect(neighboursOf(odd, a.id)).toBe(neighboursOf(odd, a.id));
  });

  it("sees each edge from both of its ends", () => {
    for (const node of graph.nodes) {
      const { outgoing, incoming } = neighboursOf(graph, node.id);
      for (const target of outgoing) {
        expect(neighboursOf(graph, target.id).incoming).toContainEqual(node);
      }
      for (const source of incoming) {
        expect(neighboursOf(graph, source.id).outgoing).toContainEqual(node);
      }
    }
  });
});
