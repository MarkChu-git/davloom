import { createProcessor } from "@mdx-js/mdx";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { headingsOf } from "../markdown/headings";
import { ANCHOR_MARK } from "../markdown/prepare";
import { MDX_INLINE_MARK as I, MDX_SLOT_LANGUAGE } from "../mdx/slots";
import { BODY_NAME, remarkDocsBody, SLOT_NAME, transformMdxTree } from "./mdxBody";
import type { MdxNode } from "./mdxTree";

/** What a page becomes: its tree after MDX's own remark plugins and the engine's. */
const treeOf = (source: string): MdxNode => {
  let tree: MdxNode | undefined;
  const processor = createProcessor({
    remarkPlugins: [remarkDocsBody, () => (node: MdxNode) => void (tree = node)],
  });
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- unified types run as taking the compiled tree
  processor.runSync(processor.parse({ value: source, path: "page.mdx" }) as never, {
    value: source,
    path: "page.mdx",
  });
  if (tree === undefined) throw new Error("no tree");
  return tree;
};

/** A node as a short value: a body is its Markdown and its pieces, an element its name and children. */
type Shape = string | { readonly markdown: string; readonly slots: readonly Shape[] } | Shape[];
const shape = (node: MdxNode): Shape => {
  if (node.name === BODY_NAME) {
    const [attribute] = node.attributes ?? [];
    const markdown =
      typeof attribute === "object" && attribute !== null && "value" in attribute
        ? String(attribute.value)
        : "";
    return { markdown, slots: (node.children ?? []).map(shape) };
  }
  const [first] = node.children ?? [];
  if (node.name === SLOT_NAME && first !== undefined) return shape(first);
  if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
    const children = (node.children ?? []).map(shape);
    return children.length === 0 ? `<${node.name}>` : [`<${node.name}>`, ...children];
  }
  if (node.type === "text") return node.value ?? "";
  return node.type;
};
const page = (source: string): Shape[] =>
  (treeOf(source).children ?? []).filter((node) => node.type !== "mdxjsEsm").map(shape);

const fence = (index: number, prefix = "") =>
  `\`\`\`${MDX_SLOT_LANGUAGE}\n${prefix}${index}\n${prefix}\`\`\``;
const anchor = (id: string) => ` ${ANCHOR_MARK}${id}${ANCHOR_MARK}`;

const CASES: readonly (readonly [string, string, Shape[]])[] = [
  ["plain Markdown", "Text.\n", [{ markdown: "Text.", slots: [] }]],
  ["an empty page", "", []],
  [
    "a heading on the last line, with no line break after it",
    "Text.\n\n## End",
    [{ markdown: `Text.\n\n## End${anchor("end")}`, slots: [] }],
  ],
  [
    "a heading, which gets the anchor `headingsOf` gives it",
    "# Title\n\nText.\n",
    [{ markdown: `# Title${anchor("title")}\n\nText.`, slots: [] }],
  ],
  [
    "a component between paragraphs",
    "One.\n\n<Callout>\n\nTwo.\n\n</Callout>\n\nThree.\n",
    [
      {
        markdown: `One.\n\n${fence(0)}\n\nThree.`,
        slots: [["<Callout>", { markdown: "Two.", slots: [] }]],
      },
    ],
  ],
  [
    "a component that holds a line of text, which MDX draws",
    '<Callout title="x">One line.</Callout>\n',
    [{ markdown: fence(0), slots: [["<Callout>", "One line."]] }],
  ],
  [
    "components that hold only components, kept for the outer one to read",
    '<Tabs>\n<Tab title="a">\n\nOne.\n\n</Tab>\n<Tab title="b">Two.</Tab>\n</Tabs>\n',
    [
      {
        markdown: fence(0),
        slots: [["<Tabs>", ["<Tab>", { markdown: "One.", slots: [] }], ["<Tab>", "Two."]]],
      },
    ],
  ],
  [
    "a component inside a line of text",
    "Press <Kbd>Ctrl</Kbd> now.\n",
    [{ markdown: `Press ${I}0${I} now.`, slots: [["<Kbd>", "Ctrl"]] }],
  ],
  [
    "an expression inside a line of text",
    "It is {1 + 1}.\n",
    [{ markdown: `It is ${I}0${I}.`, slots: ["mdxTextExpression"] }],
  ],
  [
    "an expression of its own, a block",
    "One.\n\n{[1, 2].join()}\n",
    [{ markdown: `One.\n\n${fence(0)}`, slots: ["mdxFlowExpression"] }],
  ],
  [
    "a comment, which is cut out",
    "One.\n\n{/* note */}\n\nTwo.\n",
    [{ markdown: "One.\n\n\nTwo.", slots: [] }],
  ],
  ["a page of only a comment", "{/* note */}\n", []],
  ["a comment inside a line", "One {/* note */} two.\n", [{ markdown: "One  two.", slots: [] }]],
  [
    "a component in a list item, which keeps the item's indent",
    "- One\n\n  <Callout>\n  Two\n  </Callout>\n",
    [
      {
        markdown: `- One\n\n  ${fence(0, "  ")}`,
        slots: [["<Callout>", { markdown: "Two", slots: [] }]],
      },
    ],
  ],
  [
    "a component in a quote, which keeps the quote's marks",
    "> One\n>\n> <Callout>\n> Two\n> </Callout>\n",
    [
      {
        markdown: `> One\n>\n> ${fence(0, "> ")}`,
        slots: [["<Callout>", { markdown: "Two", slots: [] }]],
      },
    ],
  ],
  [
    "Markdown inside an indented component, taken back to the margin",
    "<Callout>\n  One\n\n  - two\n    - three\n</Callout>\n",
    [
      {
        markdown: fence(0),
        slots: [["<Callout>", { markdown: "One\n\n- two\n  - three", slots: [] }]],
      },
    ],
  ],
  [
    "headings in components, numbered across the page",
    "## 安装\n\n<Callout>\n\n## 安装\n\n</Callout>\n",
    [
      {
        markdown: `## 安装${anchor("安装")}\n\n${fence(0)}`,
        slots: [["<Callout>", { markdown: `## 安装${anchor("安装-1")}`, slots: [] }]],
      },
    ],
  ],
  [
    "a heading with its own anchor, and one left out of the table of contents",
    "## Install [#setup]\n\n## Changelog [!toc]\n",
    [{ markdown: `## Install${anchor("setup")}\n\n## Changelog${anchor("changelog")}`, slots: [] }],
  ],
  [
    "a heading only the table of contents shows, with a component in it",
    "Before\n\n## Use <Badge>new</Badge> [toc]\n\nAfter\n",
    [{ markdown: "Before\n\n\n\nAfter", slots: [] }],
  ],
  [
    "a heading with a closing run of #",
    "## Title ##\n",
    [{ markdown: `## Title${anchor("title")}`, slots: [] }],
  ],
  [
    "a heading in a quote, which has no anchor, as on a Markdown page",
    "> ## Quoted\n",
    [{ markdown: "> ## Quoted", slots: [] }],
  ],
  [
    "a heading after an export that holds a line starting with #",
    "export const a = `\n# not a heading\n`;\n\n# Title\n",
    [{ markdown: `# Title${anchor("title")}`, slots: [] }],
  ],
  [
    "an export between headings, which readers never see",
    "# T\n\nexport const x = 1\n\n## U\n",
    [{ markdown: `# T${anchor("t")}\n\n## U${anchor("u")}`, slots: [] }],
  ],
  [
    "an import and an export between paragraphs",
    'One.\n\nimport A from "./a"\n\nTwo.\n\nexport const b = 1\n\nThree.\n',
    [{ markdown: "One.\n\nTwo.\n\nThree.", slots: [] }],
  ],
  [
    "a comment that holds a heading, which takes no anchor from the heading after it",
    "# Intro\n\n{/*\n# Setup\nold\n*/}\n\n## Setup\n",
    [{ markdown: `# Intro${anchor("intro")}\n\n\n## Setup${anchor("setup")}`, slots: [] }],
  ],
  [
    "an expression whose template literal holds a line starting with #",
    "# A\n\n{`\n# Fake\n`}\n\n## Fake\n",
    [
      {
        markdown: `# A${anchor("a")}\n\n${fence(0)}\n\n## Fake${anchor("fake")}`,
        slots: ["mdxFlowExpression"],
      },
    ],
  ],
  [
    "a component in a heading, anchored by the heading's plain text",
    "## Use <Badge>new</Badge>\n",
    [{ markdown: `## Use ${I}0${I}${anchor("use-new")}`, slots: [["<Badge>", "new"]] }],
  ],
  [
    "a comment in a heading, anchored by the heading's plain text",
    "## Hello {/* x */}\n\n## Hello\n",
    [{ markdown: `## Hello ${anchor("hello")}\n\n## Hello${anchor("hello-1")}`, slots: [] }],
  ],
  [
    "a comment on the first line of a quote, which keeps the next line in the quote",
    "> {/* note */}\n> Quoted text\n",
    [{ markdown: "> Quoted text", slots: [] }],
  ],
];

describe("remarkDocsBody", () => {
  it.each(CASES)("turns %s into Markdown and pieces of JSX", (_, source, expected) => {
    expect(page(source)).toEqual(expected);
  });

  it("keeps the page's imports and exports, first", () => {
    const tree = treeOf('import A from "./a";\n\nexport const b = 1;\n\nText.\n');
    expect(tree.children?.map((node) => node.type)).toEqual([
      "mdxjsEsm",
      "mdxjsEsm",
      "mdxJsxFlowElement",
    ]);
  });

  it.each([
    ["an indented heading inside a component", "<Callout>\n    ## Title\n</Callout>\n", 2],
    ["a heading underlined with =", "Title\n=====\n", 1],
  ])("stops on %s, with the line", (_, source, line) => {
    expect(() => treeOf(source)).toThrow(`page.mdx:${line}: write this heading as "## Title"`);
  });

  it("gives a tree with no children one with none", () => {
    const tree: MdxNode = { type: "root" };
    transformMdxTree(tree, "", "page.mdx");
    expect(tree.children).toEqual([]);
  });

  it("names the file a node with no place is in", () => {
    const processor = createProcessor({
      remarkPlugins: [
        () => (tree: MdxNode) => {
          const first = tree.children?.[0];
          if (first !== undefined) delete first.position;
        },
        remarkDocsBody,
      ],
    });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as in treeOf
    const tree = processor.parse("Text.\n") as never;
    expect(() => processor.runSync(tree, { value: "Text.\n" })).toThrow(
      "page.mdx: the MDX parser gave a paragraph no place in the file",
    );
  });

  // The anchors written into the Markdown are those the table of contents and the search find in
  // the page's Markdown, for any run of headings and paragraphs, in or out of components.
  it("anchors every heading as headingsOf does, for any page", () => {
    const word = fc.constantFrom(
      "Install",
      "安装",
      "Use it",
      "配置",
      "FAQ",
      "Install",
      "Learn C#",
      "C# ##",
      "a _b_ c",
      "`code` here",
      "\\[l\\](u)",
      "x [#a_b]",
      "x [#-_a_-]",
      "x [#a&quot;b]",
      "x [#*y*]",
    );
    const block = fc.oneof(
      word.map((text) => `## ${text}`),
      word.map((text) => `  ### ${text}`),
      word.map((text) => `Some ${text}.`),
      word.map((text) => `<Callout>\n\n## ${text}\n\n</Callout>`),
      fc.constant("```\n```js\n# fake\n```"),
    );
    fc.assert(
      fc.property(fc.array(block, { minLength: 1, maxLength: 12 }), (blocks) => {
        const source = `${blocks.join("\n\n")}\n`;
        const written: string[] = [];
        const collect = (shapes: readonly Shape[]): void => {
          for (const item of shapes) {
            if (typeof item === "object" && !Array.isArray(item)) {
              for (const line of item.markdown.split("\n")) {
                const at = line.indexOf(ANCHOR_MARK);
                // The anchor is written with its punctuation escaped, which the renderer reads.
                if (at !== -1) written.push(line.slice(at + 1, -1).replaceAll(/\\(.)/g, "$1"));
              }
              collect(item.slots);
            } else if (Array.isArray(item)) {
              collect(item);
            }
          }
        };
        collect(page(source));
        expect(written.toSorted()).toEqual(
          headingsOf(source)
            .map((heading) => heading.id)
            .toSorted(),
        );
      }),
    );
  });
});
