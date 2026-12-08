import { array, assert, constantFrom, property } from "fast-check";
import { describe, expect, it } from "vitest";
import {
  ANCHOR_MARK,
  LINKED_IMAGE,
  PACKAGE_MANAGERS,
  SLOT_LANGUAGE,
  convertCommand,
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
      `# Title ${ANCHOR_MARK}title${ANCHOR_MARK}\n\n## 安装 ${ANCHOR_MARK}section${ANCHOR_MARK}\n`,
    );
  });

  it("gives a heading inside a container the number it has on the page, once", () => {
    const { blocks } = prepare("## 甲\n\n:::steps\n### 乙\n\n### 丙\n:::\n\n## 丁");
    const body = blocks[0]?.kind === "directive" ? blocks[0].body : "";
    expect(body).toBe(
      `### 乙 ${ANCHOR_MARK}section-1${ANCHOR_MARK}\n\n### 丙 ${ANCHOR_MARK}section-2${ANCHOR_MARK}`,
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
