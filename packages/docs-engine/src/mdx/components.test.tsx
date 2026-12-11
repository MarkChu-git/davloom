import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { evaluateSync } from "@mdx-js/mdx";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import * as runtime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { DocMarkdown } from "../markdown/DocMarkdown";
import { headingsOf } from "../markdown/headings";
import { PageHeadings, PageLinks } from "../markdown/pageContext";
import { remarkDocsBody } from "../node/mdxBody";
import { pageSourceFromDisk } from "../node/source";
import {
  Accordion,
  Accordions,
  Card,
  DocsMdxBody,
  File,
  Files,
  Folder,
  mdxComponents,
  resolveHref,
  Step,
  Tab,
  useMDXComponents,
} from "./components";

afterEach(cleanup);
beforeEach(() => localStorage.clear());

/** An MDX page compiled as the build compiles it, with the engine's plugin. */
const pageOf = (source: string) =>
  evaluateSync(source, { ...runtime, remarkPlugins: [remarkDocsBody] }).default;

/** The page's headings and its link resolver, as `DocPage` gives them. */
const Frame = ({ markdown, children }: { markdown: string; children: ReactNode }) => (
  <DocsEngineProvider locale="en">
    <PageHeadings value={headingsOf(markdown)}>
      <PageLinks value={(text) => text.replaceAll("(./", "(/docs/")}>{children}</PageLinks>
    </PageHeadings>
  </DocsEngineProvider>
);

/** The HTML of a page, with React's generated ids made one name, as two trees number them apart. */
const html = (node: ReactNode): string => renderToStaticMarkup(node).replace(/_R_[\w-]+_/g, "_R_");

/** Components a page of the tests names: a key and a note. */
const Kbd = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;
const Note = ({ children }: { children: ReactNode }) => <aside>{children}</aside>;

const mdxHtml = (source: string, components: Record<string, unknown> = mdxComponents) => {
  const Page = pageOf(source);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a map as loose as an author's
  const map = components as never;
  return html(
    <Frame markdown={source}>
      <Page components={map} />
    </Frame>,
  );
};

const markdownHtml = (source: string) =>
  html(
    <Frame markdown={source}>
      <DocMarkdown source={source.replaceAll("(./", "(/docs/")} />
    </Frame>,
  );

// Each block written as components and as the Markdown that draws it: an MDX page must look the
// same as a Markdown page, so the two give the same HTML.
const SAME: readonly (readonly [string, string, string])[] = [
  [
    "Markdown alone",
    '# Title\n\nText with a [link](./setup) and `code`.\n\n## Part\n\n- one\n- two\n\n```ts title="a.ts" {1}\nconst a = 1;\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n',
    '# Title\n\nText with a [link](./setup) and `code`.\n\n## Part\n\n- one\n- two\n\n```ts title="a.ts" {1}\nconst a = 1;\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n',
  ],
  [
    "a callout",
    '# T\n\n<Callout type="warn" title="Careful">\n\nA **b**.\n\n</Callout>\n',
    '# T\n\n:::warning{title="Careful"}\nA **b**.\n:::\n',
  ],
  ["a callout of the default kind", "<Callout>\n\nA.\n\n</Callout>\n", ":::info\nA.\n:::\n"],
  [
    "tabs",
    '<Tabs>\n<Tab title="a">\n\nOne.\n\n</Tab>\n<Tab title="b">\n\nTwo.\n\n</Tab>\n</Tabs>\n',
    ':::tabs\n:::tab{title="a"}\nOne.\n:::\n:::tab{title="b"}\nTwo.\n:::\n:::\n',
  ],
  [
    "tabs of a group",
    '<Tabs group="os">\n<Tab title="a">\n\nOne.\n\n</Tab>\n</Tabs>\n',
    ':::tabs{group=os}\n:::tab{title="a"}\nOne.\n:::\n:::\n',
  ],
  [
    "steps",
    "<Steps>\n<Step>\n\n### One\n\nA.\n\n</Step>\n<Step>\n\n### Two\n\nB.\n\n</Step>\n</Steps>\n",
    ":::steps\n### One\n\nA.\n\n### Two\n\nB.\n:::\n",
  ],
  [
    "accordions",
    '<Accordions type="single">\n<Accordion title="Q" open>\n\nA.\n\n</Accordion>\n<Accordion title="R">\n\nB.\n\n</Accordion>\n</Accordions>\n',
    ':::accordions{type=single}\n:::accordion{title="Q" open}\nA.\n:::\n:::accordion{title="R"}\nB.\n:::\n:::\n',
  ],
  [
    "a file tree",
    '<Files>\n<Folder name="src">\n<File name="a.ts" />\n</Folder>\n<File name="b.md" />\n</Files>\n',
    ":::files\n- src/\n  - a.ts\n- b.md\n:::\n",
  ],
  [
    "cards",
    '<Cards>\n<Card title="Setup" href="./setup" description="Deploy **it**." />\n<Card title="Plain" />\n</Cards>\n',
    ":::cards\n- [Setup](./setup) — Deploy **it**.\n- Plain\n:::\n",
  ],
  ["a table of contents", "## A\n\n<InlineTOC />\n\n## B\n", "## A\n\n:::toc\n:::\n\n## B\n"],
  [
    "Chinese headings in and out of components",
    "## 安装\n\n<Callout>\n\n## 配置\n\n</Callout>\n\n## 使用\n",
    "## 安装\n\n:::info\n## 配置\n:::\n\n## 使用\n",
  ],
];

describe("an MDX page", () => {
  it.each(SAME)("draws %s as the Markdown page does", (_, mdx, markdown) => {
    expect(mdxHtml(mdx)).toBe(markdownHtml(markdown));
  });

  it("draws a Markdown file it includes as that file's own page draws it, containers included", () => {
    const dir = mkdtempSync(join(tmpdir(), "docs-engine-included-"));
    try {
      const fence = "```";
      writeFileSync(join(dir, "shared.md"), "Shared {text} and <b>tags</b>.\n");
      writeFileSync(
        join(dir, "note.md"),
        [
          "## Set up {first} [#setup]",
          "",
          ':::warning{title="Before you delete <all>"}',
          "A callout with **Markdown** and {braces}.",
          ":::",
          "",
          ":::tabs",
          ':::tab{title="macOS"}',
          "Open **Terminal**.",
          ":::",
          ':::tab{title="Windows"}',
          "Open **PowerShell**.",
          ":::",
          ":::",
          "",
          `${fence}package-install`,
          "# the framework",
          "astro",
          fence,
          "",
          "::include[./shared.md]",
          "",
          `${fence}ts title="a.ts" {1}`,
          "const a = { b: 1 };",
          fence,
          "",
          "> a quote with `code {y}",
          "> <z>` over two lines",
          "",
          ":::files",
          "- src/",
          "  - {id}.ts",
          "  - <name>.md",
          ":::",
          "",
          ":::cards",
          "- [Use {x}](/a) — about <b>",
          ":::",
          "",
        ].join("\n"),
      );
      const mdx = pageSourceFromDisk("# Title\n\n<include>./note.md</include>\n", "page.mdx", dir);
      const md = pageSourceFromDisk("# Title\n\n::include[./note.md]\n", "page.md", dir);
      const drawn = markdownHtml(md);
      // The page really has its containers, tabs and code, not their text.
      expect(drawn).toContain("Before you delete &lt;all&gt;");
      expect(drawn).not.toContain(":::");
      expect(drawn).toContain("Windows");
      const text = new DOMParser().parseFromString(drawn, "text/html").body.textContent ?? "";
      expect(text).toContain("npm install astro");
      expect(text).toContain("{id}.ts");
      expect(text).toContain("<name>.md");
      expect(text).toContain("Use {x}");
      expect(text).not.toContain("\\");
      expect(drawn).toContain("# the framework");
      expect(mdxHtml(mdx)).toBe(drawn);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("draws a component and an expression inside a line of text where they were", () => {
    const out = mdxHtml("Press <Kbd>Ctrl</Kbd> and {1 + 1} keys.\n", { ...mdxComponents, Kbd });
    expect(out).toContain("Press <kbd>Ctrl</kbd> and 2 keys.");
  });

  it("draws a block of its own code and a value it exports", () => {
    const out = mdxHtml('export const name = "Davloom";\n\n# Title\n\n{name.toUpperCase()}\n');
    expect(out).toContain("DAVLOOM");
  });

  it("resolves a link, inline code and an image inside a component's line of text", () => {
    const out = mdxHtml("<Note>See [setup](./setup), `x` and ![a cat](/cat.png).</Note>\n", {
      ...mdxComponents,
      Note,
    });
    expect(out).toContain('href="/docs/setup"');
    expect(out).toMatch(/<code[^>]*>x<\/code>/);
    expect(out).toContain('alt="a cat"');
  });

  it("draws a component inside a list item, in the item", () => {
    const out = mdxHtml("- one\n\n  <Callout>\n  Two\n  </Callout>\n- three\n");
    const item = out.slice(out.indexOf("<li"), out.indexOf("</li>"));
    expect(item).toContain("astryx-banner");
    expect(item).toContain("Two");
  });

  it("switches tabs and opens a section, as a reader does", () => {
    const Page = pageOf(
      '<Tabs>\n<Tab title="macOS">\n\nOpen Terminal.\n\n</Tab>\n<Tab title="Windows">\n\nOpen PowerShell.\n\n</Tab>\n</Tabs>\n\n<Accordion title="Is it free?">\n\nYes.\n\n</Accordion>\n',
    );
    render(
      <Frame markdown="">
        <Page components={mdxComponents} />
      </Frame>,
    );
    expect(screen.getByText("Open Terminal.")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Windows" }));
    expect(screen.getByText("Open PowerShell.")).toBeTruthy();
    const section = screen.getByRole("button", { name: "Is it free?" });
    expect(section.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(section);
    expect(section.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Yes.")).toBeTruthy();
  });
});

/** A component as a page draws it: in the Markdown renderer's frame, where its block was. */
const inPage = (node: ReactNode): string =>
  html(<DocsMdxBody markdown={"```davloommdx\n0\n```"}>{node}</DocsMdxBody>);

describe("the components alone", () => {
  const CALLOUTS: readonly (readonly [Record<string, string>, string])[] = [
    [{ type: "warn" }, ":::warning\nA.\n:::"],
    [{ type: "error" }, ":::danger\nA.\n:::"],
    [{ type: "idea" }, ":::tip\nA.\n:::"],
    [{ type: "success" }, ":::success\nA.\n:::"],
    [{ kind: "important" }, ":::important\nA.\n:::"],
    [{ kind: "note", type: "warn" }, ":::note\nA.\n:::"],
    [{ type: "unknown" }, ":::info\nA.\n:::"],
  ];

  it.each(CALLOUTS)("draws a callout of %o", (props, markdown) => {
    const { Callout } = mdxComponents;
    expect(
      inPage(
        <Callout {...props}>
          <DocsMdxBody markdown="A." />
        </Callout>,
      ),
    ).toBe(html(<DocMarkdown source={markdown} />));
  });

  it.each([
    ["a title", { title: "a" }, "a"],
    ["a value", { value: "b" }, "b"],
    ["its place in items", {}, "c"],
  ])("names a tab by %s", (_, props, name) => {
    const { Tabs } = mdxComponents;
    render(
      <Tabs items={["x", "c"]}>
        <Tab>first</Tab>
        <Tab {...props}>second</Tab>
      </Tabs>,
    );
    expect(screen.getAllByRole("tab")[1]?.getAttribute("aria-controls")).toBeTruthy();
    expect(screen.getByRole("tab", { name })).toBeTruthy();
  });

  it("names a tab by its number when nothing else names it", () => {
    const { Tabs } = mdxComponents;
    render(
      <Tabs groupId="g">
        <Tab>first</Tab>
        <Tab>second</Tab>
      </Tabs>,
    );
    expect(screen.getByRole("tab", { name: "Tab 1" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Tab 2" })).toBeTruthy();
  });

  it.each([
    ["a tab", <Tab key="t">inside</Tab>, "inside"],
    ["a step", <Step key="s">inside</Step>, "inside"],
  ])("shows %s outside its group as its content", (_, node, text) => {
    expect(html(node)).toBe(text);
  });

  it.each([
    [
      "an accordion",
      <Accordion key="a" title="Q" defaultOpen>
        <DocsMdxBody markdown="A." />
      </Accordion>,
      ':::accordion{title="Q" open}\nA.\n:::',
    ],
    ["a folder", <Folder key="f" name="src" />, ":::files\n- src/\n:::"],
    ["a file", <File key="f" name="a.ts" />, ":::files\n- a.ts\n:::"],
    ["a card", <Card key="c" title="Plain" />, ":::cards\n- Plain\n:::"],
  ])("draws %s outside its group as a group of one", (_, node, markdown) => {
    expect(inPage(node)).toBe(html(<DocMarkdown source={markdown} />));
  });

  it("names a section by its number when it has no title", () => {
    render(
      <Accordions>
        <Accordion>A.</Accordion>
        <Accordion>B.</Accordion>
      </Accordions>,
    );
    expect(screen.getByRole("button", { name: /Section 2/ })).toBeTruthy();
  });

  it("names a file by a number, and leaves a file with no name unnamed", () => {
    // An author's MDX may give a prop of any type, or none.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a number where a name goes
    const named = { name: 3 } as unknown as { name: string };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- no name at all
    const unnamed = {} as { name: string };
    expect(
      inPage(
        <Files>
          <File {...named} />
          <File {...unnamed} />
        </Files>,
      ),
    ).toBe(
      html(<DocMarkdown source={":::files\n- 3\n- x\n:::"} />).replace(
        /(<\/svg>)x(<\/span>)/,
        "$1$2",
      ),
    );
  });

  it.each([
    ["a piece the build did not give it as nothing", "```davloommdx\n4\n```", ""],
    ["a fence with no language as code", "```\nplain\n```", "```\nplain\n```"],
  ])("draws %s", (_, markdown, same) => {
    expect(html(<DocsMdxBody markdown={markdown} />)).toBe(html(<DocMarkdown source={same} />));
  });

  it("draws a card's children in place of its description", () => {
    expect(html(<Card title="T">What it does</Card>)).toContain("What it does");
  });

  it("is the map the compiled pages ask for", () => {
    expect(useMDXComponents()).toBe(mdxComponents);
  });

  it.each([
    ["a link it resolves", (text: string) => text.replace("(a)", "(/b)"), "a", "/b"],
    ["an answer that is no link", () => "nothing", "a", "a"],
    ["an answer that does not end the link", (text: string) => `${text} more`, "a", "a"],
  ])("resolves an address through %s", (_, resolve, href, expected) => {
    expect(resolveHref(resolve, href)).toBe(expected);
  });

  it("draws a link with no address as a button", () => {
    const { a: Link } = mdxComponents;
    expect(html(<Link>x</Link>)).toContain("<button");
  });

  it("draws an image with no address as one with none", () => {
    const { img: Image } = mdxComponents;
    expect(html(<Image />)).toContain('alt=""');
  });
});
