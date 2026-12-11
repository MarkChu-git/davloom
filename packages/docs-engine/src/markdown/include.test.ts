import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  codeRegion,
  expandIncludes,
  markdownSection,
  matchInclude,
  regionMark,
  resolveIncludePath,
} from "./include";

describe("matchInclude", () => {
  it.each([
    ["::include[./a.md]", { spec: "./a.md", attrs: {} }],
    ["  ::include[ ./a.md#part ]  ", { spec: "./a.md#part", attrs: {} }],
    [
      "::include[./a.ts]{lang=ts meta='title=\"a.ts\"'}",
      { spec: "./a.ts", attrs: { lang: "ts", meta: 'title="a.ts"' } },
    ],
    ["::include[./a.md]{}", { spec: "./a.md", attrs: {} }],
    ["<include>./a.md</include>", { spec: "./a.md", attrs: {} }],
    ['<include lang="ts">./a.ts</include>', { spec: "./a.ts", attrs: { lang: "ts" } }],
    ["<include\tcwd>a.md</include>", { spec: "a.md", attrs: { cwd: "true" } }],
  ])("reads %s", (line, request) => {
    expect(matchInclude(line)).toEqual(request);
  });

  it.each([
    "Text",
    ":::include[./a.md]",
    "::include[./a.md",
    "::include[./a.md] trailing",
    "::include[./a.md]{lang=ts",
    "<included>./a.md</include>",
    "<include",
    "<include lang=ts",
    "<include>./a.md",
    "<include>",
  ])("reads %s as no include", (line) => {
    expect(matchInclude(line)).toBeUndefined();
  });
});

describe("resolveIncludePath", () => {
  it.each([
    ["docs/a", "./b.md", "docs/a/b.md"],
    ["docs/a", "../c.md", "docs/c.md"],
    ["docs", "../../../c.md", "c.md"],
    ["/root/docs", "./x/../y.md", "/root/docs/y.md"],
    ["", "a.md", "a.md"],
    ["/", "../a.md", "/a.md"],
  ])("resolves %s and %s", (from, path, expected) => {
    expect(resolveIncludePath(from, path)).toBe(expected);
  });

  it("never leaves a . or .. part and never climbs above its start", () => {
    const part = fc.constantFrom("a", "b", ".", "..", "");
    fc.assert(
      fc.property(
        fc.array(part, { maxLength: 6 }),
        fc.array(part, { maxLength: 6 }),
        (from, path) => {
          const parts = resolveIncludePath(from.join("/"), path.join("/")).split("/");
          expect(parts.filter((p) => p === "." || p === "..")).toEqual([]);
        },
      ),
    );
  });
});

describe("regionMark", () => {
  it.each([
    ["// #region install", { kind: "start", name: "install" }],
    ["  // #endregion install", { kind: "end", name: "install" }],
    ["<!-- #region notes -->", { kind: "start", name: "notes" }],
    ["/* #region a */", { kind: "start", name: "a" }],
    ["(* #region a *)", { kind: "start", name: "a" }],
    ["# region install", { kind: "start", name: "install" }],
    ["#region install", { kind: "start", name: "install" }],
    ["#Region install", { kind: "start", name: "install" }],
    ["#End Region", { kind: "end", name: "" }],
    ["#pragma region a", { kind: "start", name: "a" }],
    ["REM #region a", { kind: "start", name: "a" }],
    ["@rem #endregion", { kind: "end", name: "" }],
    [":: #region a", { kind: "start", name: "a" }],
    ["-- #region a", { kind: "start", name: "a" }],
    ["//#region\ta", { kind: "start", name: "a" }],
    ["<!-- #endregion-->", { kind: "end", name: "" }],
  ])("reads %s", (line, mark) => {
    expect(regionMark(line)).toEqual(mark);
  });

  it.each(["bun install", "// regional", "// #regions", "# heading", "//", "<!-- note -->"])(
    "reads %s as no mark",
    (line) => {
      expect(regionMark(line)).toBeUndefined();
    },
  );
});

describe("codeRegion", () => {
  const code = [
    "before",
    "  // #region outer",
    "  one",
    "  // #region inner",
    "    two",
    "  // #endregion",
    "",
    "  three",
    "  // #endregion outer",
    "// #region open",
    "never closed",
  ].join("\n");

  it.each([
    ["outer", "one\n  two\n\nthree"],
    ["inner", "two"],
    ["missing", undefined],
    ["open", undefined],
  ])("takes the region %s", (name, expected) => {
    expect(codeRegion(code, name)).toBe(expected);
  });

  it("ends a region at an #endregion with its own name, past regions inside it", () => {
    expect(codeRegion("#region a\n#region b\nx\n#endregion a", "a")).toBe("x");
  });

  it("takes a region of blank lines as it is", () => {
    expect(codeRegion("#region a\n\n#endregion", "a")).toBe("");
  });
});

describe("markdownSection", () => {
  const page = [
    "# Page",
    "",
    "```md",
    ":::section{#fenced}",
    "no",
    ":::",
    "```",
    "",
    ":::section{#box}",
    "In the box.",
    ":::",
    "",
    ":::section{#open}",
    "",
    '<section id="tag">',
    "In the tag.",
    "</section>",
    "",
    '<section id="line">On one line.</section>',
    '<section id="unclosed">',
    "<section>",
    "<section id='x'",
    "<sections id='y'>",
    "",
    "## Setup",
    "",
    "Steps.",
    "",
    "### Detail",
    "",
    "More.",
    "",
    "## Next",
    "",
    "Last.",
  ].join("\n");

  it.each([
    ["box", "In the box."],
    ["tag", "In the tag."],
    ["line", "On one line."],
    ["setup", "## Setup\n\nSteps.\n\n### Detail\n\nMore."],
    ["detail", "### Detail\n\nMore."],
    ["next", "## Next\n\nLast."],
    ["fenced", undefined],
    ["open", undefined],
    ["unclosed", undefined],
    ["x", undefined],
    ["y", undefined],
  ])("takes the part %s", (name, expected) => {
    expect(markdownSection(page, name)).toBe(expected);
  });
});

describe("expandIncludes", () => {
  const files: Record<string, string> = {
    "docs/note.md": "---\ntitle: Note\n---\n\nA shared note.\n",
    "docs/nested.md": "Before.\n\n::include[./note.md]\n",
    "docs/parts.md": "## One\n\nFirst.\n\n## Two\n\nSecond.",
    "docs/setup.sh": "# #region install\nbun install\n# #endregion\nbun run check\n",
    "docs/ticks.md": "````\n```\n````",
    "docs/loop.md": "::include[./loop2.md]",
    "docs/loop2.md": "::include[./loop.md]",
    "shared/root.md": "From the root.",
    "docs/Dockerfile": "FROM oven/bun",
    "docs/sub.d/config": "key = 1",
    "docs/.env": "A=1",
  };
  const options = { read: (path: string) => files[path], root: "" };
  const expand = (source: string) => expandIncludes(source, "docs/page.md", options);

  it.each([
    ["::include[./Dockerfile]", "```\nFROM oven/bun\n```"],
    ["::include[./sub.d/config]", "```\nkey = 1\n```"],
    ["::include[./.env]", "```\nA=1\n```"],
    [
      "::include[./Dockerfile]{meta='title=\"Dockerfile\"'}",
      '```text title="Dockerfile"\nFROM oven/bun\n```',
    ],
    ["::include[./Dockerfile]{lang=dockerfile}", "```dockerfile\nFROM oven/bun\n```"],
  ])(
    "gives %s the language of its file name only, and none when it has no extension",
    (source, expected) => {
      expect(expand(source)).toBe(expected);
      // Never a folder of the machine that built it.
      expect(
        expandIncludes(source, "/home/build/site.d/docs/page.md", {
          read: (path) => files[path.replace("/home/build/site.d/", "")],
        }),
      ).toBe(expected);
    },
  );

  it.each([
    ["no include", "Text only.", "Text only."],
    ["a word that is no include", "We include it.", "We include it."],
    ["a Markdown file without its frontmatter", "::include[./note.md]", "A shared note."],
    ["an include inside an include", "::include[./nested.md]", "Before.\n\nA shared note."],
    ["a heading's part", "::include[./parts.md#two]", "## Two\n\nSecond."],
    [
      "a code file",
      "::include[./setup.sh]",
      "```sh\n# #region install\nbun install\n# #endregion\nbun run check\n```",
    ],
    [
      "a region with a title",
      "::include[./setup.sh#install]{meta='title=\"setup.sh\"'}",
      '```sh title="setup.sh"\nbun install\n```',
    ],
    [
      "a Markdown file as code",
      "::include[./note.md]{lang=md}",
      "```md\n---\ntitle: Note\n---\n\nA shared note.\n```",
    ],
    [
      "code with a fence in it",
      "::include[./ticks.md]{lang=md}",
      "`````md\n````\n```\n````\n`````",
    ],
    ["a path from the root", "::include[shared/root.md]{cwd}", "From the root."],
    ["an indented include", "- Item\n\n  ::include[./note.md]", "- Item\n\n  A shared note."],
    ["the MDX form", "<include>./note.md</include>", "A shared note."],
    [
      "the MDX form on several lines",
      '<include lang="sh">\n  ./setup.sh#install\n</include>',
      "```sh\nbun install\n```",
    ],
    ["an opening tag that is never closed", "<include>\n./note.md", "<include>\n./note.md"],
    [
      "an include inside a fence",
      "```md\n::include[./note.md]\n```",
      "```md\n::include[./note.md]\n```",
    ],
  ])("expands %s", (_name, source, expected) => {
    expect(expand(source)).toBe(expected);
  });

  it('resolves a path from the directory of the page by default, and from "" with cwd and no root', () => {
    expect(
      expandIncludes("::include[shared/root.md]{cwd}", "docs/page.md", { read: (p) => files[p] }),
    ).toBe("From the root.");
  });

  it.each([
    [
      "a missing file",
      "::include[./none.md]",
      "docs/page.md: cannot include ./none.md: there is no file docs/none.md",
    ],
    ["a missing region", "::include[./setup.sh#none]", "docs/setup.sh has no region none"],
    [
      "a missing section",
      "::include[./parts.md#none]",
      "docs/parts.md has no section or heading none",
    ],
    [
      "a circle",
      "::include[./loop.md]",
      "docs/page.md -> docs/loop.md -> docs/loop2.md -> docs/loop.md",
    ],
    ["a page including itself", "::include[./page.md]", "the includes go round in a circle"],
  ])("throws on %s", (_name, source, message) => {
    expect(() => expand(source)).toThrow(message);
  });

  it("returns a page with no include as it is", () => {
    fc.assert(
      fc.property(fc.string(), (source) => {
        fc.pre(!source.includes("include"));
        expect(expand(source)).toBe(source);
      }),
    );
  });
});
