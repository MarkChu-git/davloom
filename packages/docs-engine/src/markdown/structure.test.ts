import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { headingsOf } from "./headings";
import { parseCards, parseFileTree, parseFiles, splitSteps, type FileNode } from "./structure";

describe("parseCards", () => {
  it.each([
    ["- [A](/a) — about a", [{ title: "A", href: "/a", description: "about a" }]],
    ["* [A](/a): about a", [{ title: "A", href: "/a", description: "about a" }]],
    ["+ [A](/a) - about a", [{ title: "A", href: "/a", description: "about a" }]],
    ["- [A](/a)", [{ title: "A", href: "/a", description: "" }]],
    ["- [A](/a) about a", [{ title: "A", href: "/a", description: "about a" }]],
    ["- [A](/a)\n  goes on\n  and on", [{ title: "A", href: "/a", description: "goes on and on" }]],
    ["- no link", [{ title: "no link", description: "" }]],
    ["stray\n\n- [A](/a)", [{ title: "A", href: "/a", description: "" }]],
    ["", []],
  ])("reads %j", (body, expected) => {
    expect(parseCards(body)).toEqual(expected);
  });
});

describe("parseFiles", () => {
  it("builds the tree from the indentation, whatever its width", () => {
    expect(parseFiles("- a/\n    - b.ts\n    - c/\n        - d.ts\n- e")).toEqual([
      {
        name: "a",
        isFolder: true,
        children: [
          { name: "b.ts", isFolder: false, children: [] },
          {
            name: "c",
            isFolder: true,
            children: [{ name: "d.ts", isFolder: false, children: [] }],
          },
        ],
      },
      { name: "e", isFolder: false, children: [] },
    ]);
  });

  it("makes a folder of a name with items under it, and drops marks around names", () => {
    expect(parseFiles("- **src**\n  - `a.ts`\ntext\n")).toEqual([
      { name: "src", isFolder: true, children: [{ name: "a.ts", isFolder: false, children: [] }] },
    ]);
  });
});

const file = (name: string): FileNode => ({ name, isFolder: false, children: [] });
const folder = (name: string, children: FileNode[] = []): FileNode => ({
  name,
  isFolder: true,
  children,
});

describe("parseFileTree", () => {
  it.each<[string, string, FileNode[]]>([
    [
      "the tree that `tree` prints, under one root",
      "project\n├── src\n│   ├── index.js\n│   └── utils\n│       └── helper.js\n├── package.json",
      [
        folder("project", [
          folder("src", [file("index.js"), folder("utils", [file("helper.js")])]),
          file("package.json"),
        ]),
      ],
    ],
    [
      "several names at the left edge, indented with spaces only",
      "src/\n  index.js\npackage.json",
      [folder("src", [file("index.js")]), file("package.json")],
    ],
    ["a folder named by its slash, with nothing in it", "empty/\n", [folder("empty")]],
    ["blank lines and spaces after a name", "a  \n\n└── b\n   \n", [folder("a", [file("b")])]],
    ["Windows line ends", "a\r\n└── b\r\n", [folder("a", [file("b")])]],
    [
      "a name back at a column already used goes under the name left of it",
      "a\n├── b\n│   └── c\n└── d\n    └── e",
      [folder("a", [folder("b", [file("c")]), folder("d", [file("e")])])],
    ],
    ["nothing but marks", "│\n├──\n", []],
    ["a line that is only a slash", "a/\n└── /\n/", [folder("a")]],
    [
      "tabs, which go on to the next stop of four columns",
      "a\n\tb\n\t\tc\n  \td",
      [folder("a", [folder("b", [file("c")]), file("d")])],
    ],
    ["nothing", "", []],
  ])("reads %s", (_case, code, expected) => {
    expect(parseFileTree(code)).toEqual(expected);
  });

  /** The tree drawn as `tree` draws it, with the box-drawing marks before each name. */
  const drawn = (nodes: readonly FileNode[], prefix = ""): string[] =>
    nodes.flatMap((node, index) => {
      const last = index === nodes.length - 1;
      return [
        `${prefix}${last ? "└── " : "├── "}${node.name}${node.isFolder && node.children.length === 0 ? "/" : ""}`,
        ...drawn(node.children, `${prefix}${last ? "    " : "│   "}`),
      ];
    });
  /** The same tree as the nested list a `files` container holds. */
  const listed = (nodes: readonly FileNode[], indent = ""): string[] =>
    nodes.flatMap((node) => [
      `${indent}- ${node.name}${node.isFolder && node.children.length === 0 ? "/" : ""}`,
      ...listed(node.children, `${indent}  `),
    ]);

  const name = fc.stringMatching(/^[a-z][a-z0-9._-]{0,8}$/u);
  const { tree } = fc.letrec<{ tree: FileNode[]; node: FileNode }>((at) => ({
    tree: fc.array(at("node"), { maxLength: 4 }),
    node: fc.oneof(
      { depthSize: "small", withCrossShrink: true },
      name.map(file),
      fc.tuple(name, at("tree")).map(([label, children]) => folder(label, children)),
    ),
  }));

  it("reads a drawn tree as the container reads the same tree as a list", () => {
    fc.assert(
      fc.property(name, tree, (root, children) => {
        const whole = [folder(root, children)];
        const fromDrawing = parseFileTree([`${root}/`, ...drawn(children)].join("\n"));
        expect(fromDrawing).toEqual(parseFiles(listed(whole).join("\n")));
        expect(fromDrawing).toEqual(whole);
      }),
    );
  });
});

describe("splitSteps", () => {
  it("takes each ### heading as a step and the text before as the intro", () => {
    expect(splitSteps("Intro\n\n### One\n\ntext 1\n\n### Two ###\n\ntext 2\n")).toEqual({
      intro: "Intro",
      steps: [
        { title: "One", level: 3, markdown: "text 1" },
        { title: "Two", level: 3, markdown: "text 2" },
      ],
    });
  });

  it.each([1, 2, 3, 4, 5, 6])(
    "takes the headings of level %i as the steps, with smaller ones inside them",
    (level) => {
      const mark = "#".repeat(level);
      const smaller = level === 6 ? "text" : `${mark}# Detail`;
      expect(splitSteps(`${mark} One\n\n${smaller}\n\n${mark} Two\n\nb`)).toEqual({
        intro: "",
        steps: [
          { title: "One", level, markdown: smaller },
          { title: "Two", level, markdown: "b" },
        ],
      });
    },
  );

  it.each([
    ["a mark in the text, not a closing sequence", "### Use C#\n\nx", "Use C#"],
    ["closing marks after a space", "### Use C ##  \n\nx", "Use C"],
    ["up to three spaces before the marks", "   ### Indented\n\nx", "Indented"],
  ])("reads the title with %s", (_case, markdown, title) => {
    expect(splitSteps(markdown).steps[0]?.title).toBe(title);
  });

  it.each([
    ["a backtick fence", "```bash\n# install deps\nbun i\n```"],
    ["a tilde fence", "~~~sh\n# install deps\n### not a step\n~~~"],
    ["a longer fence that holds a shorter one", "````md\n```\n# inside\n```\n### inside too\n````"],
    ["an indented fence", "  ```\n  # install deps\n  ```"],
    ["indented code", "    # install deps"],
  ])("reads no heading inside %s", (_case, code) => {
    expect(splitSteps(`### Install\n\n${code}\n\n### Run\n\nb`)).toEqual({
      intro: "",
      steps: [
        { title: "Install", level: 3, markdown: code },
        { title: "Run", level: 3, markdown: "b" },
      ],
    });
  });

  it("reads everything after a fence that is never closed as code", () => {
    expect(splitSteps("### Install\n\n```bash\n# deps\n### Run\n")).toEqual({
      intro: "",
      steps: [{ title: "Install", level: 3, markdown: "```bash\n# deps\n### Run" }],
    });
  });

  const PIECES = [
    "# One",
    "## Two",
    "### Three",
    "#### Four",
    "text",
    "",
    "```",
    "~~~",
    "````",
    "```bash",
    "# comment",
    "    # indented",
    "### Use C#",
  ];
  it("takes as steps the lines the table of contents takes as headings, at their highest level", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...PIECES), { maxLength: 14 }), (pieces) => {
        const body = pieces.join("\n");
        const headings = headingsOf(body);
        const level = Math.min(...headings.map((heading) => heading.level));
        const steps = splitSteps(body).steps;
        expect(steps.map((step) => step.level)).toEqual(
          headings.filter((heading) => heading.level === level).map((heading) => heading.level),
        );
        expect(steps.map((step) => step.title)).toEqual(
          headings.filter((heading) => heading.level === level).map((heading) => heading.text),
        );
      }),
    );
  });

  it("does not take seven marks or marks without a space for a heading", () => {
    expect(splitSteps("####### Seven\n\n###tight").steps).toEqual([]);
  });

  it("has no steps without a heading", () => {
    expect(splitSteps("just text")).toEqual({ intro: "just text", steps: [] });
  });
});
