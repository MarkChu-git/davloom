import { array, assert, constantFrom, property } from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ANCHOR_MARK,
  LINKED_IMAGE,
  PACKAGE_MANAGERS,
  SLOT_LANGUAGE,
  closesFence,
  convertCommand,
  headingTailStart,
  infoParts,
  markLinkedImages,
  matchAlert,
  matchDirective,
  matchFence,
  packageInstall,
  parseAttributes,
  parseInfo,
  prepare,
  readMarkers,
  type Block,
} from "./prepare";

const slot = (index: number, indent = "") =>
  `${indent}\`\`\`${SLOT_LANGUAGE}\n${indent}${index}\n${indent}\`\`\``;

const directive = (block: Block | undefined) => {
  if (block?.kind !== "directive") throw new Error(`not a directive: ${JSON.stringify(block)}`);
  return block;
};
const group = (block: Block | undefined) => {
  if (block?.kind !== "codegroup") throw new Error(`not a code group: ${JSON.stringify(block)}`);
  return block.items;
};
const code = (block: Block | undefined) => {
  if (block?.kind !== "code") throw new Error(`not a code block: ${JSON.stringify(block)}`);
  return block.spec;
};

describe("attributes", () => {
  it.each([
    ["", {}],
    [undefined, {}],
    ['title="A b" group=os', { title: "A b", group: "os" }],
    ["title='x'", { title: "x" }],
    ["open", { open: "true" }],
    ['a-b="1" c', { "a-b": "1", c: "true" }],
  ])("reads %j", (text, expected) => {
    expect(parseAttributes(text)).toEqual(expected);
  });
});

describe("the info string of a fence", () => {
  it.each([
    ["", { lang: "" }],
    ["ts", { lang: "ts" }],
    ['ts title="a.ts"', { lang: "ts", title: "a.ts" }],
    ["ts title='b c.ts'", { lang: "ts", title: "b c.ts" }],
    ['bash tab="npm"', { lang: "bash", tab: "npm" }],
    ["ts {1,3-5}", { lang: "ts", lines: [1, 3, 4, 5] }],
    ["ts {5-3}", { lang: "ts", lines: [3, 4, 5] }],
    ["ts {,2}", { lang: "ts", lines: [2] }],
    ["ts {}", { lang: "ts", lines: [] }],
    ["ts showLineNumbers", { lang: "ts", lineNumbers: true }],
    ["ts lineNumbers", { lang: "ts", lineNumbers: true }],
    ["diff-ts diff", { lang: "diff-ts", diff: true }],
    ["ts wrap", { lang: "ts", wrap: true }],
    ["ts unknown-word", { lang: "ts" }],
    ['title="only"', { lang: "", title: "only" }],
    ['ts other="x"', { lang: "ts" }],
    ["ts lineNumbers=4", { lang: "ts", lineNumbers: true, startLine: 4 }],
    ['ts showLineNumbers="12"', { lang: "ts", lineNumbers: true, startLine: 12 }],
    ["ts lineNumbers=0", { lang: "ts", lineNumbers: false }],
    ["ts lineNumbers=x", { lang: "ts", lineNumbers: false }],
    ['ts lineNumbers="-2"', { lang: "ts", lineNumbers: false }],
    ["ts lineNumbers=1234567890", { lang: "ts", lineNumbers: false }],
    ["ts other=4", { lang: "ts", lineNumbers: false }],
    ["ts noCopy", { lang: "ts", noCopy: true }],
    ['bash tab="macOS" tab-group="shell"', { lang: "bash", tab: "macOS", group: "shell" }],
  ])("reads %j", (info, expected) => {
    expect(parseInfo(info)).toMatchObject({
      lineNumbers: false,
      diff: false,
      wrap: false,
      lines: [],
      ...expected,
    });
  });
});

describe("marker comments in code", () => {
  it.each([
    ["a\nb // [!code highlight]\nc", { code: "a\nb\nc", lines: [2], diff: false }],
    ["a # [!code focus]\nb", { code: "a\nb", lines: [1], diff: false }],
    ["<p> <!-- [!code highlight] -->", { code: "<p>", lines: [1], diff: false }],
    ["a /* [!code highlight] */", { code: "a", lines: [1], diff: false }],
    ["select 1 -- [!code highlight]", { code: "select 1", lines: [1], diff: false }],
    ["keep\nplain", { code: "keep\nplain", lines: [], diff: false }],
    [
      "same\nold // [!code --]\nnew // [!code ++]",
      { code: " same\n-old\n+new", lines: [], diff: true },
    ],
    // A number marks that many lines, from the line the notation ends.
    ["a // [!code highlight:3]\nb\nc\nd", { code: "a\nb\nc\nd", lines: [1, 2, 3], diff: false }],
    // A comment alone on its line goes, and marks the lines after it.
    ["  // [!code highlight]\n  a\nb", { code: "  a\nb", lines: [1], diff: false }],
    ["// [!code highlight:2]\na\nb\nc", { code: "a\nb\nc", lines: [1, 2], diff: false }],
    // A comment with words of its own stays, and marks the lines after it (Fumadocs' docs).
    [
      "// statically cached [!code highlight:2]\na\nb\nc",
      { code: "// statically cached\na\nb\nc", lines: [2, 3], diff: false },
    ],
    [
      "<!-- a note [!code focus] -->\n<p>",
      { code: "<!-- a note -->\n<p>", lines: [2], diff: false },
    ],
    // Code before the comment is code, whatever it starts with.
    ["#include <a> // [!code highlight]\nb", { code: "#include <a>\nb", lines: [1], diff: false }],
    // A range of added or removed lines.
    ["// [!code ++:2]\nx\ny\nz", { code: "+x\n+y\n z", lines: [], diff: true }],
    // An escaped notation shows as written, and marks nothing.
    [
      "a // [\\!code highlight]\n// [\\!code word:Fumadocs]",
      { code: "a // [!code highlight]\n// [!code word:Fumadocs]", lines: [], diff: false },
    ],
  ])("reads %j", (text, expected) => {
    expect(readMarkers(text)).toEqual(expected);
  });
});

describe("package commands", () => {
  it.each([
    ["npm install", "pnpm", "pnpm install"],
    ["npm install foo", "yarn", "yarn add foo"],
    ["npm i foo bar", "bun", "bun add foo bar"],
    ["npm install -D foo", "bun", "bun add -d foo"],
    ["npm install -D foo", "pnpm", "pnpm add -D foo"],
    ["npm uninstall foo", "pnpm", "pnpm remove foo"],
    ["npm rm", "yarn", "yarn remove"],
    ["npm run build", "bun", "bun run build"],
    ["npx vite", "pnpm", "pnpm dlx vite"],
    ["npx vite", "yarn", "yarn dlx vite"],
    ["npx vite", "bun", "bunx vite"],
    ["npm", "bun", "npm"],
    ["echo hi", "bun", "echo hi"],
    ["npm install foo", "npm", "npm install foo"],
  ] as const)("writes `%s` for %s as `%s`", (line, manager, expected) => {
    expect(convertCommand(line, manager)).toBe(expected);
  });
});

describe("preparing a page", () => {
  it("leaves plain Markdown as it is, but for the anchor written after each heading", () => {
    expect(prepare("Some *text*.\n\n- a\n- b\n")).toEqual({
      markdown: "Some *text*.\n\n- a\n- b\n",
      blocks: [],
    });
    expect(prepare("# Title\n\n## 安装 ##\n").markdown).toBe(
      `# Title ${ANCHOR_MARK}title${ANCHOR_MARK}\n\n## 安装 ${ANCHOR_MARK}安装${ANCHOR_MARK}\n`,
    );
  });

  it.each([
    ["## Installation [#install]", `## Installation ${ANCHOR_MARK}install${ANCHOR_MARK}`],
    ["## Changelog [!toc] ##", `## Changelog ${ANCHOR_MARK}changelog${ANCHOR_MARK}`],
    ["## 安装 [#setup] [!toc]  ", `## 安装 ${ANCHOR_MARK}setup${ANCHOR_MARK}`],
    ["## API Reference [toc]", ""],
    ["## [toc]", `## [toc] ${ANCHOR_MARK}toc${ANCHOR_MARK}`],
    ["##   Spaced [#s]", `##   Spaced ${ANCHOR_MARK}s${ANCHOR_MARK}`],
  ])("writes %j without the marks at its end, with its anchor", (line, written) => {
    expect(prepare(line).markdown).toBe(written);
  });

  it("gives a heading inside a container the number it has on the page, once", () => {
    const { blocks } = prepare("## 甲\n\n:::steps\n### 甲\n\n### 甲\n:::\n\n## 甲");
    const body = blocks[0]?.kind === "directive" ? blocks[0].body : "";
    expect(body).toBe(
      `### 甲 ${ANCHOR_MARK}甲-1${ANCHOR_MARK}\n\n### 甲 ${ANCHOR_MARK}甲-2${ANCHOR_MARK}`,
    );
    // The body, prepared on its own as a step is, keeps the anchors it was given.
    expect(prepare(body).markdown).toBe(body);
  });

  it("puts a slot where a code block was and keeps what the fence asked for", () => {
    const { markdown, blocks } = prepare(
      'before\n\n```ts title="a.ts" {2}\nx\ny // [!code highlight]\n```\nafter',
    );
    expect(markdown).toBe(`before\n\n\n${slot(0)}\n\nafter`);
    expect(code(blocks[0])).toMatchObject({
      lang: "ts",
      title: "a.ts",
      code: "x\ny",
      lines: [2, 2],
    });
  });

  it("takes a fence that is never closed to the end of the page", () => {
    const { blocks, markdown } = prepare("```bash\nrun\nmore");
    expect(code(blocks[0]).code).toBe("run\nmore");
    expect(markdown).toBe(`\n${slot(0)}\n`);
  });

  it("closes a fence only with as many marks as it opened with", () => {
    const { blocks } = prepare("````md\n```\ninner\n```\n````");
    expect(code(blocks[0]).code).toBe("```\ninner\n```");
  });

  it("reads a tilde fence", () => {
    const { blocks } = prepare("~~~text\nx\n~~~");
    expect(code(blocks[0])).toMatchObject({ lang: "text", code: "x" });
  });

  it("keeps the indent of a fence inside a list item, and takes it off the code", () => {
    const { markdown, blocks } = prepare(
      "1. step\n\n   ```bash\n   run\n     deeper\n   ```\n2. next",
    );
    expect(markdown).toBe(`1. step\n\n${slot(0, "   ")}\n2. next`);
    expect(code(blocks[0]).code).toBe("run\n  deeper");
  });

  it("makes a diff of a block that marks lines added and removed", () => {
    const { blocks } = prepare("```ts\nold // [!code --]\nnew // [!code ++]\n```");
    expect(code(blocks[0])).toMatchObject({ diff: true, code: "-old\n+new" });
  });

  it("joins consecutive blocks that name a tab, whatever the blank lines between", () => {
    const { markdown, blocks } = prepare(
      '```bash tab="macOS"\na\n```\n\n\n```bash tab="Linux"\nb\n```\n\n```bash tab="Windows"\nc\n```\n\ntext',
    );
    expect(blocks).toHaveLength(1);
    expect(group(blocks[0]).map((item) => item.tab)).toEqual(["macOS", "Linux", "Windows"]);
    expect(markdown.match(new RegExp(SLOT_LANGUAGE, "g"))).toHaveLength(1);
  });

  it("does not join a tab to a block after text, or to one without a tab", () => {
    const { blocks } = prepare(
      '```bash tab="a"\n1\n```\n\ntext\n\n```bash tab="b"\n2\n```\n```bash\n3\n```\n```bash tab="c"\n4\n```',
    );
    expect(blocks.map((block) => block.kind)).toEqual(["code", "code", "code", "code"]);
  });

  it("shows an npm fence in each package manager", () => {
    const { blocks } = prepare("```npm\nnpm install foo -D\n```");
    const items = group(blocks[0]);
    expect(items.map((item) => item.tab)).toEqual([...PACKAGE_MANAGERS]);
    expect(items.map((item) => item.code)).toEqual([
      "npm install foo -D",
      "pnpm add foo -D",
      "yarn add foo -D",
      "bun add foo -d",
    ]);
    expect(items.every((item) => item.lang === "bash")).toBe(true);
  });

  it.each([
    ["astro", "npm install astro"],
    ["astro @astrojs/mdx -D", "npm install astro @astrojs/mdx -D"],
    ["npm run build", "npm run build"],
    ["npx create-astro", "npx create-astro"],
    ["npm-run-all", "npm install npm-run-all"],
    ["npmlog -D", "npm install npmlog -D"],
    ["npxify", "npm install npxify"],
    ["astro\nnpm run dev", "npm install astro\nnpm run dev"],
    ["astro\n\n  typescript -D", "npm install astro\n\nnpm install typescript -D"],
  ])("reads the package-install fence %j as %j", (body, command) => {
    expect(packageInstall(body)).toBe(command);
    const items = group(prepare(`\`\`\`package-install\n${body}\n\`\`\``).blocks[0]);
    expect(items.map((item) => item.tab)).toEqual([...PACKAGE_MANAGERS]);
    expect(items[0]?.code).toBe(command);
  });

  it("converts each line of a package-install fence on its own for each manager", () => {
    const items = group(prepare("```package-install\nastro\nnpm-run-all -D\n```").blocks[0]);
    expect(items.map((item) => item.code)).toEqual([
      "npm install astro\nnpm install npm-run-all -D",
      "pnpm add astro\npnpm add npm-run-all -D",
      "yarn add astro\nyarn add npm-run-all -D",
      "bun add astro\nbun add npm-run-all -d",
    ]);
  });

  it.each(["# install deps", "  # indented comment", "#no-space"])(
    "keeps the comment line %j as it is in every tab of a package-install or npm fence",
    (comment) => {
      expect(packageInstall(`${comment}\nastro`)).toBe(`${comment}\nnpm install astro`);
      for (const fence of ["package-install", "npm"]) {
        const body = fence === "npm" ? "npm install astro" : "astro";
        const items = group(prepare(`\`\`\`${fence}\n${comment}\n${body}\n\`\`\``).blocks[0]);
        expect(items.map((item) => item.code.split("\n")[0])).toEqual(
          PACKAGE_MANAGERS.map(() => comment),
        );
        expect(items.map((item) => item.code.split("\n")[1])).toEqual([
          "npm install astro",
          "pnpm add astro",
          "yarn add astro",
          "bun add astro",
        ]);
      }
    },
  );

  it.each([
    "## Show a heading only in the list with `[toc]`",
    "## Hide it with `[!toc]`",
    "## Own anchor `[#x]`",
  ])("keeps a heading whose mark is inside code on the page: %j", (line) => {
    const { markdown } = prepare(line);
    expect(markdown.startsWith(line)).toBe(true);
  });

  it("shares the choice of a tab set with every set of the same tab-group", () => {
    const items = group(
      prepare(
        '```bash tab="macOS" tab-group="shell"\nopen\n```\n```powershell tab="Windows"\nstart\n```',
      ).blocks[0],
    );
    expect(items.map((item) => item.group)).toEqual(["shell", undefined]);
  });

  it("gives a container the label in brackets after its name as its title", () => {
    expect(directive(prepare(":::warn[Back up first]\nbody\n:::").blocks[0])).toMatchObject({
      name: "warn",
      attrs: { title: "Back up first" },
    });
    expect(
      directive(prepare(':::tip[Label]{title="Attribute"}\nbody\n:::').blocks[0]).attrs,
    ).toEqual({ title: "Attribute" });
  });

  it("reads a container, with its attributes and body", () => {
    const { markdown, blocks } = prepare(
      'text\n\n:::warning{title="Careful"}\nbody\n\nmore\n:::\n\nend',
    );
    expect(markdown).toBe(`text\n\n\n${slot(0)}\n\n\nend`);
    expect(directive(blocks[0])).toMatchObject({
      name: "warning",
      attrs: { title: "Careful" },
      body: "body\n\nmore",
    });
  });

  it("nests containers of the same colon count, and with more", () => {
    const { blocks } = prepare(
      ":::tabs{group=os}\n:::tab{title=A}\none\n:::\n:::tab{title=B}\ntwo\n:::\n:::\n\n::::cards\n:::note\nx\n:::\n::::",
    );
    expect(blocks).toHaveLength(2);
    expect(directive(blocks[0]).body).toBe(":::tab{title=A}\none\n:::\n:::tab{title=B}\ntwo\n:::");
    expect(directive(blocks[1])).toMatchObject({ name: "cards", body: ":::note\nx\n:::" });
  });

  it("does not take a line of colons inside a code fence for the end of a container", () => {
    const { blocks } = prepare(":::note\n```text\n:::\n```\ntail\n:::\nafter");
    expect(directive(blocks[0]).body).toBe("```text\n:::\n```\ntail");
  });

  it("leaves a container that is never closed as the text it is", () => {
    const source = ":::note\nno end";
    expect(prepare(source)).toEqual({ markdown: source, blocks: [] });
  });

  it("leaves a line of colons that opens nothing", () => {
    const source = "a\n:::\nb";
    expect(prepare(source)).toEqual({ markdown: source, blocks: [] });
  });

  it.each([
    ["NOTE", "note"],
    ["tip", "tip"],
    ["IMPORTANT", "important"],
    ["Warning", "warning"],
    ["CAUTION", "danger"],
  ])("turns a GitHub alert of %s into a %s container", (kind, name) => {
    const { markdown, blocks } = prepare(`> [!${kind}]\n> first\n>\n> second\nnot quoted`);
    expect(directive(blocks[0])).toMatchObject({ name, body: "first\n\nsecond" });
    expect(markdown).toBe(`\n${slot(0)}\n\nnot quoted`);
  });

  it("takes text after the alert marker as the first line", () => {
    const { blocks } = prepare("> [!NOTE] inline\n> next");
    expect(directive(blocks[0]).body).toBe("inline\nnext");
  });

  it("leaves an ordinary quote alone", () => {
    const source = "> just a quote\n> [!UNKNOWN] x";
    expect(prepare(source)).toEqual({ markdown: source, blocks: [] });
  });

  it("numbers the blocks in page order", () => {
    const { markdown, blocks } = prepare("```a\n1\n```\n:::note\nx\n:::\n```b\n2\n```");
    expect(blocks.map((block) => block.kind)).toEqual(["code", "directive", "code"]);
    for (const index of [0, 1, 2]) expect(markdown).toContain(`\`\`\`${SLOT_LANGUAGE}\n${index}\n`);
  });

  it("never throws and holds each slot's block, whatever the text", () => {
    assert(
      property(
        array(
          constantFrom(
            "```",
            "```ts",
            "~~~",
            ":::",
            ":::note",
            "> [!NOTE]",
            "> x",
            "text",
            "",
            "  ```bash",
            "- item",
          ),
          { maxLength: 24 },
        ),
        (parts) => {
          const { markdown, blocks } = prepare(parts.join("\n"));
          const slots = [...markdown.matchAll(new RegExp(`${SLOT_LANGUAGE}\\n\\s*(\\d+)\\n`, "g"))];
          expect(slots.map((match) => Number(match[1]))).toEqual(
            Array.from({ length: slots.length }, (_, index) => index).slice(0, slots.length),
          );
          expect(slots.length).toBeLessThanOrEqual(blocks.length);
        },
      ),
    );
  });
});

describe("an image inside a link", () => {
  it.each([
    ["[![a](x.svg)](https://e.com)", `[![a](x.svg${LINKED_IMAGE})](https://e.com)`],
    ['[![a](x.svg "T")](u)', `[![a](x.svg${LINKED_IMAGE} "T")](u)`],
    [
      "see [![](x.svg)](u) and [![b](y.png)](v)",
      `see [![](x.svg${LINKED_IMAGE})](u) and [![b](y.png${LINKED_IMAGE})](v)`,
    ],
    ["![a](x.png)", "![a](x.png)"],
    ["[a link](u)", "[a link](u)"],
    ["[![a](x.svg#top)](u)", "[![a](x.svg#top)](u)"],
  ])("%s becomes %s", (line, expected) => {
    expect(prepare(line).markdown).toBe(expected);
  });

  it("is left alone inside a code fence", () => {
    const source = "```md\n[![a](x.svg)](u)\n```";
    expect(prepare(source).blocks).toEqual([
      expect.objectContaining({
        kind: "code",
        spec: expect.objectContaining({ code: "[![a](x.svg)](u)" }),
      }),
    ]);
  });
});

describe("a math fence", () => {
  it("becomes a block of its own, with its text kept as written", () => {
    const { blocks, markdown } = prepare("Before\n\n```math\n\\frac{a}{b}\n```\n\nAfter");
    expect(blocks).toEqual([{ kind: "math", code: "\\frac{a}{b}" }]);
    expect(markdown).toContain(SLOT_LANGUAGE);
    expect(markdown).not.toContain("frac");
  });

  it("is not made of a fence whose language only starts with math", () => {
    expect(prepare("```mathematica\nx\n```").blocks).toEqual([
      expect.objectContaining({ kind: "code" }),
    ]);
  });
});

describe("a files fence", () => {
  it("becomes a file tree, in the page and in a list item", () => {
    const { blocks, markdown } = prepare(
      "```files\napp\n├── src/\n└── a.ts\n```\n\n- Item\n\n  ```files\n  b\n  ```",
    );
    expect(blocks).toEqual([
      {
        kind: "files",
        nodes: [
          {
            name: "app",
            isFolder: true,
            children: [
              { name: "src", isFolder: true, children: [] },
              { name: "a.ts", isFolder: false, children: [] },
            ],
          },
        ],
      },
      { kind: "files", nodes: [{ name: "b", isFolder: false, children: [] }] },
    ]);
    expect(markdown).not.toContain("├──");
    expect(markdown).toContain(`  \`\`\`${SLOT_LANGUAGE}\n  1\n`);
  });

  it("stays a code block when it names nothing, or when its language only starts with files", () => {
    expect(prepare("```files\n\n```").blocks).toEqual([expect.objectContaining({ kind: "code" })]);
    expect(prepare("```filesystem\na\n```").blocks).toEqual([
      expect.objectContaining({ kind: "code" }),
    ]);
  });
});

describe("a Markdown example", () => {
  it("takes a md fence marked example as one block that holds its Markdown once", () => {
    const body = "> [!TIP]\n> Hello\n\n:::cards\n- [A](a.md)\n:::";
    const prepared = prepare(`Before.\n\n\`\`\`md example\n${body}\n\`\`\`\n\nAfter.`);
    expect(prepared.blocks).toEqual([{ kind: "example", code: body }]);
    expect(prepared.markdown).toBe(`Before.\n\n\n${slot(0)}\n\n\nAfter.`);
  });

  it.each(["md example", "markdown example", 'md title="x" example', "md   example"])(
    "knows %s",
    (info) => {
      expect(prepare(`\`\`\`${info}\nx\n\`\`\``).blocks).toEqual([{ kind: "example", code: "x" }]);
    },
  );

  it.each([
    "md",
    "md examples",
    "ts example",
    "md notexample",
    "example",
    'md title="an example file"',
    "md title='an example'",
  ])("leaves %s as a plain code block", (info) => {
    expect(prepare(`\`\`\`${info}\nx\n\`\`\``).blocks.map((block) => block.kind)).toEqual(["code"]);
  });

  it("keeps a nested fence and a container line inside the example", () => {
    const body = "```ts\nconst a = 1;\n```\n\n:::note\nhi\n:::";
    const prepared = prepare(`\`\`\`\`md example\n${body}\n\`\`\`\``);
    expect(prepared.blocks).toEqual([{ kind: "example", code: body }]);
  });

  it("does not let an example join the tabs of the code blocks around it", () => {
    const prepared = prepare(
      '```bash tab="a"\n1\n```\n\n```md example\nx\n```\n\n```bash tab="b"\n2\n```',
    );
    expect(prepared.blocks.map((block) => block.kind)).toEqual(["code", "example", "code"]);
  });
});

describe("reading a line without backtracking", () => {
  it.each([
    ["[![a](x.svg)](u)", `[![a](x.svg${LINKED_IMAGE})](u)`],
    ['[![a](x.svg\t"T")](u)', `[![a](x.svg${LINKED_IMAGE}\t"T")](u)`],
    ['[![a](x.svg  "T")]( more', `[![a](x.svg${LINKED_IMAGE}  "T")]( more`],
    ["[![a](x.svg )](u)", "[![a](x.svg )](u)"],
    ['[![a](x.svg "T" )](u)', '[![a](x.svg "T" )](u)'],
    ['[![a](x.svg "T)](u)', '[![a](x.svg "T)](u)'],
    ["[![a](x.svg#top)](u)", "[![a](x.svg#top)](u)"],
    ["[![a]()](u)", "[![a]()](u)"],
    ["[![a] (x)](u)", "[![a] (x)](u)"],
    ["[![a](x)]", "[![a](x)]"],
    ["[![a [b]](x)](u)", "[![a [b]](x)](u)"],
    ["[![[![a](x)](u)", `[![[![a](x${LINKED_IMAGE})](u)`],
    ["[![a](x[![b](y)](u)", `[![a](x[![b](y${LINKED_IMAGE})](u)`],
    ["[![a](x)](u)[![b](y)](v)", `[![a](x${LINKED_IMAGE})](u)[![b](y${LINKED_IMAGE})](v)`],
    ["[![a](x)](u", `[![a](x${LINKED_IMAGE})](u`],
    ["[![", "[!["],
    ["", ""],
  ])("marks the images inside links in %j", (line, expected) => {
    expect(markLinkedImages(line)).toBe(expected);
  });

  it.each([
    ["```", { indent: "", marks: "```", info: "" }],
    ["~~~~  ts title=x", { indent: "", marks: "~~~~", info: "ts title=x" }],
    ["   ```\t \tjs\t", { indent: "   ", marks: "```", info: "js\t" }],
    ["```js`", { indent: "", marks: "```", info: "js`" }],
    ["`````````", { indent: "", marks: "`````````", info: "" }],
  ])("reads %j as an opening fence", (line, expected) => {
    expect(matchFence(line)).toEqual(expected);
  });

  it.each(["``", "~~", "    ```", "`~`", "```js\r", "``` js\u2028", "```\n", "", " ", "x```"])(
    "does not read %j as an opening fence",
    (line) => {
      expect(matchFence(line)).toBeUndefined();
    },
  );

  it.each([
    ["```", "`", 3, true],
    ["````", "`", 3, true],
    ["   ```\t ", "`", 3, true],
    ["    ```", "`", 3, false],
    ["```", "`", 4, false],
    ["```js", "`", 3, false],
    ["```\r", "`", 3, false],
    ["~~~", "`", 3, false],
    ["~~~~~", "~", 4, true],
    ["", "`", 3, false],
  ])("asks whether %j closes a fence of %j x %i: %s", (line, mark, count, closes) => {
    expect(closesFence(line, mark, count)).toBe(closes);
  });

  it.each([
    [":::note", { name: "note", attrs: undefined }],
    [":::  a-1 \t", { name: "a-1", attrs: undefined }],
    ["::::tabs {group=os}\t ", { name: "tabs", attrs: "group=os" }],
    [":::a{}", { name: "a", attrs: "" }],
    [":::a {x}", { name: "a", attrs: "x" }],
    [":::a {x\ny}", { name: "a", attrs: "x\ny" }],
    [":::tip[Read this]", { name: "tip", attrs: undefined, label: "Read this" }],
    [":::tip[ A [nested] one ] {x}", { name: "tip", attrs: "x", label: "A [nested] one" }],
    [":::tip[an \\] escaped]", { name: "tip", attrs: undefined, label: "an \\] escaped" }],
    [":::tip[]", { name: "tip", attrs: undefined, label: "" }],
  ])("reads %j as an opening container", (line, expected) => {
    expect(matchDirective(line)).toEqual(expected);
  });

  it.each([
    "::note",
    ":::",
    ":::   ",
    ":::Note",
    ":::1a",
    ":::-a",
    ":::a b",
    ":::a {x",
    ":::a {x} y",
    ":::a {x}{y}",
    ":::a {x}}",
    ":::tip[open",
    ":::tip[a] b",
    ":::tip [a]",
    ":::a\r",
    ": ::a",
    " :::a",
  ])("does not read %j as an opening container", (line) => {
    expect(matchDirective(line)).toBeUndefined();
  });

  it.each([
    ["> [!NOTE]", { kind: "NOTE", text: "" }],
    [">[!tip]\ttext", { kind: "tip", text: "text" }],
    ["> [!Caution]   two  words ", { kind: "Caution", text: "two  words " }],
    [">\t\t[!WARNING]x", { kind: "WARNING", text: "x" }],
    ["> [!important] [!note]", { kind: "important", text: "[!note]" }],
  ])("reads %j as the first line of an alert", (line, expected) => {
    expect(matchAlert(line)).toEqual(expected);
  });

  it.each([
    "> [!NOTES]",
    "> [!NOTE",
    "> [! NOTE]",
    "> [!]",
    " > [!NOTE]",
    "[!NOTE]",
    "> [!NOTE]\r",
    "> [!TIP]\u2028x",
    "> [!\u0130\u017f]",
    "> [!noTe] x\ny",
  ])("does not read %j as the first line of an alert", (line) => {
    expect(matchAlert(line)).toBeUndefined();
  });

  it.each([
    ["", []],
    ["  \t ", []],
    [
      'ts title="a b" {1,3-5} wrap',
      [
        { kind: "word", text: "ts" },
        { kind: "pair", key: "title", text: "a b" },
        { kind: "lines", text: "1,3-5" },
        { kind: "word", text: "wrap" },
      ],
    ],
    [
      "a='x y'b",
      [
        { kind: "pair", key: "a", text: "x y" },
        { kind: "word", text: "b" },
      ],
    ],
    ['a="x', [{ kind: "word", text: 'a="x' }]],
    ["a='x\"y'", [{ kind: "pair", key: "a", text: 'x"y' }]],
    ["a=b", [{ kind: "word", text: "a=b" }]],
    ['="x"', [{ kind: "word", text: '="x"' }]],
    [
      "{1 2}{x}",
      [
        { kind: "lines", text: "1 2" },
        { kind: "word", text: "{x}" },
      ],
    ],
    ["{1,2", [{ kind: "word", text: "{1,2" }]],
    [
      "{ 1 { 2 }",
      [
        { kind: "word", text: "{" },
        { kind: "word", text: "1" },
        { kind: "lines", text: " 2 " },
      ],
    ],
    ["{}", [{ kind: "lines", text: "" }]],
    ["x{1}", [{ kind: "word", text: "x{1}" }]],
    [
      "a\u00a0b",
      [
        { kind: "word", text: "a" },
        { kind: "word", text: "b" },
      ],
    ],
  ])("splits the info string %j", (info, expected) => {
    expect(infoParts(info)).toEqual(expected);
  });

  it.each([
    ["Title", 5],
    ["Title  \t", 5],
    ["Title ##", 5],
    ["Title\t## \t", 5],
    ["Title#", 6],
    ["Title ## x", 10],
    ["Title # #", 7],
    ["## ##", 2],
    ["#", 1],
    [" #", 0],
    ["\u00a0#\u00a0", 0],
    ["", 0],
    ["   ", 0],
  ])("ends the text of the heading line %j at %i", (line, end) => {
    expect(headingTailStart(line)).toBe(end);
  });

  it("keeps a heading's closing marks out of the anchored line", () => {
    const { markdown } = prepare("## Closed ##\n\n# Open\t \n\n# Hash#");
    expect(markdown.split("\n").filter((line) => line.includes(ANCHOR_MARK))).toEqual([
      `## Closed ${ANCHOR_MARK}closed${ANCHOR_MARK}`,
      `# Open ${ANCHOR_MARK}open${ANCHOR_MARK}`,
      `# Hash# ${ANCHOR_MARK}hash${ANCHOR_MARK}`,
    ]);
  });

  it("reads long runs of the characters that were ambiguous in a single pass", () => {
    const big = 50_000;
    const lines = [
      // An opening `[![` over and over, with no `]`, an address that never ends, or no closing quote.
      "[![".repeat(big),
      "[![a](x".repeat(big / 4),
      `${"[![a](x ".repeat(big / 4)}"`,
      '[![a](x "'.repeat(big / 4),
      `${"[![a](x\t".repeat(big / 4)}"t`,
      `${"[![a]".repeat(big / 4)}(x)](u)`,
      // Blanks that two neighbouring parts of one expression could both have taken.
      `\`\`\`${"\t".repeat(big)}\r`,
      `\`\`\`${" \t".repeat(big)}x\u2028`,
      `~~~${"\t".repeat(big)}${"`".repeat(big)}\r`,
      `:::a${"\t".repeat(big)}x`,
      `:::a${" ".repeat(big)}{${"\t".repeat(big)}`,
      `:::a${"{".repeat(big)}`,
      `:::${":".repeat(big)}\t${"a".repeat(big)}\t`,
      `>[!tip]${"\t".repeat(big)}\r`,
      `>${"\t".repeat(big)}[!${"note".repeat(big / 4)}`,
      `>${"[!tip]".repeat(big / 6)}${"\t".repeat(big)}\r`,
      // The parts of an info string.
      `a="${"x".repeat(big)}`,
      'a="x '.repeat(big / 5),
      "a='x ".repeat(big / 5),
      "{ 1 ".repeat(big / 4),
      `{${" 1,".repeat(big)}`,
      `${"a".repeat(big)}=`,
      `${"-".repeat(big)}="`,
      // The end of a heading line.
      `# a${" #".repeat(big)}x`,
      `# a${"\t".repeat(big)}x${"\t".repeat(big)}`,
      `# ${"#".repeat(big)}${" ".repeat(big)}x`,
    ];
    const started = performance.now();
    for (const line of lines) {
      markLinkedImages(line);
      closesFence(line, "`", 3);
      matchFence(line);
      matchDirective(line);
      matchAlert(line);
      infoParts(line);
      headingTailStart(line);
      prepare(line);
      prepare(`${line}\n\n:::note\n${line}\n:::\n\n> [!note] ${line}\n${line}`);
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
