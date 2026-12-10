import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asciiSlug, headingMarks, headingSlug, headingsOf } from "./headings";

/** The anchor of a heading as the regular expressions before `asciiSlug` made it. */
const oldSlug = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .replace(/-$/, "");

describe("headingSlug and headingsOf", () => {
  it.each([
    ["Deploy with the button", "deploy-with-the-button"],
    ["Limits of the Free plan", "limits-of-the-free-plan"],
    ["`wrangler.jsonc` and D1", "wranglerjsonc-and-d1"],
    ["What's new?", "whats-new"],
    ["  Spaces   inside  ", "spaces---inside"],
    ["Cloudflare Workers, by hand", "cloudflare-workers-by-hand"],
    ["简体中文 Chinese", "简体中文-chinese"],
    ["简体中文", "简体中文"],
    ["使用 Docker 部署（推荐）", "使用-docker-部署推荐"],
    ["Ünïcödé Straße", "ünïcödé-straße"],
    ["snake_case and kebab-case", "snake_case-and-kebab-case"],
    ["Step 1 — Install", "step-1--install"],
    ["Ⅻ and ⓐ", "ⅻ-and-ⓐ"],
    ["!!!", ""],
    ["🚀 Launch", "-launch"],
  ])("makes the anchor of %j as github-slugger does", (text, slug) => {
    expect(headingSlug(text)).toBe(slug);
  });

  it.each([
    ["`wrangler.jsonc` and D1", "wrangler-jsonc-and-d1"],
    ["What's new?", "whats-new"],
    ["  Spaces   inside  ", "spaces-inside"],
    ["简体中文 Chinese", "chinese"],
    ["简体中文", ""],
    ['"Quoted"', "quoted"],
  ])("makes the anchor %j had before (%j)", (text, slug) => {
    expect(asciiSlug(text)).toBe(slug);
  });

  it("makes the old anchor of any text as the regular expressions it replaced did", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme-composite" }), (text) => {
        expect(asciiSlug(text)).toBe(oldSlug(text));
      }),
      { numRuns: 2000 },
    );
  });

  it("keeps the letters and digits of any text, and no punctuation, symbol or space", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme" }), (text) => {
        const slug = headingSlug(text);
        // Letters, marks, digits, `_` and its kind, and the hyphens that were spaces.
        expect(/^[\p{Alphabetic}\p{M}\p{Nd}\p{Pc}-]*$/u.test(slug)).toBe(true);
        // Every letter of the text, in lower case, is in the anchor, in order.
        const letters = text.toLowerCase().replaceAll(/\P{L}/gu, "");
        expect(slug.replaceAll(/\P{L}/gu, "")).toBe(letters);
      }),
    );
  });

  it.each([
    ["Install [#setup]", { end: 7, id: "setup" }],
    ["Changelog [!toc]", { end: 9, toc: "hidden" }],
    ["API Reference [toc]", { end: 13, toc: "only" }],
    ["Both [!toc] [#both]", { end: 4, id: "both", toc: "hidden" }],
    ["Both [#both] [toc]  ", { end: 4, id: "both", toc: "only" }],
    ["Twice [#a] [#b]", { end: 10, id: "b" }],
    ["Plain", { end: 5 }],
    ["A [link] in it", { end: 14 }],
    ["Empty [#]", { end: 9 }],
    ["Blank [# ]", { end: 10 }],
    ["Unopened]", { end: 9 }],
    ["[#only]", { end: 7 }],
    ["[toc]", { end: 5 }],
    ["x [other]", { end: 9 }],
    // An anchor is one word with nothing an address, HTML or MDX would read.
    ["A [#two words]", { end: 14 }],
    ["A [#a{b}]", { end: 9 }],
    ["A [#a<b>]", { end: 9 }],
    ['A [#"q"]', { end: 8 }],
    ["Code `[toc]`", { end: 12 }],
    ["Code `[#x]`", { end: 11 }],
  ])("reads the marks at the end of %j", (text, marks) => {
    expect(headingMarks(text)).toEqual(marks);
  });

  it.each([
    [
      "## Show a heading only in the list with `[toc]`",
      "Show a heading only in the list with [toc]",
    ],
    ["## Hide it with `[!toc]`", "Hide it with [!toc]"],
    ["## Own anchor `[#x]`", "Own anchor [#x]"],
  ])("takes a mark inside code as text: %j", (line, text) => {
    const [heading] = headingsOf(line);
    expect(heading?.text).toBe(text);
    expect(heading?.toc).toBeUndefined();
    expect(heading?.id).toBe(headingSlug(text));
  });

  it.each([
    ["## Install\n## Setup [#install]", ["install", "install-1"]],
    ["## A [#x]\n## B [#x]", ["x", "x-1"]],
    ["## B [#install]\n## Install", ["install", "install-1"]],
    ["## X [#x-1]\n## X\n## X", ["x-1", "x", "x-2"]],
  ])("never gives two headings one anchor, a chosen one too: %j", (markdown, ids) => {
    expect(headingsOf(markdown).map((heading) => heading.id)).toEqual(ids);
  });

  it("never gives two headings one anchor, whatever anchors they choose", () => {
    const line = fc.tuple(
      fc.constantFrom("A", "B", "x", "Install"),
      fc.option(fc.constantFrom("x", "x-1", "install", "a"), { nil: undefined }),
    );
    fc.assert(
      fc.property(fc.array(line, { maxLength: 8 }), (lines) => {
        const markdown = lines
          .map(([text, id]) => `## ${text}${id === undefined ? "" : ` [#${id}]`}`)
          .join("\n");
        const ids = headingsOf(markdown).map((heading) => heading.id);
        expect(new Set(ids).size).toBe(ids.length);
      }),
    );
  });

  it.each([
    ["## Using \\<Tabs\\>", "Using <Tabs>"],
    ["## A \\# sign", "A # sign"],
    ["## Back \\\\ slash", "Back \\ slash"],
    ["## Not \\a escape", "Not \\a escape"],
    ["## Trailing \\", "Trailing \\"],
  ])("reads the backslash escapes of %j", (line, text) => {
    expect(headingsOf(line)[0]?.text).toBe(text);
  });

  it("reads the marks of a heading and keeps them out of its text and anchor", () => {
    const markdown = [
      "# Guide",
      "## Installation [#install]",
      "## Changelog [!toc]",
      "## API Reference [toc]",
      "## Installation",
      "## Install",
      "## 安装 [#setup] [!toc]",
    ].join("\n");
    expect(headingsOf(markdown)).toEqual([
      { id: "guide", text: "Guide", level: 1, line: 0 },
      { id: "install", text: "Installation", level: 2, line: 1, legacyId: "installation-install" },
      {
        id: "changelog",
        text: "Changelog",
        level: 2,
        line: 2,
        toc: "hidden",
        legacyId: "changelog-toc",
      },
      {
        id: "api-reference",
        text: "API Reference",
        level: 2,
        line: 3,
        toc: "only",
        legacyId: "api-reference-toc",
      },
      { id: "installation", text: "Installation", level: 2, line: 4 },
      // The chosen anchor `install` was counted, so the heading of that word gets a number; its old
      // anchor is the first heading's now, so it keeps none.
      { id: "install-1", text: "Install", level: 2, line: 5 },
      { id: "setup", text: "安装", level: 2, line: 6, toc: "hidden", legacyId: "setup-toc" },
    ]);
  });

  it("keeps the anchor a heading had before, unless a heading of the page has it now", () => {
    expect(headingsOf("## 安装\n\n## 配置\n\n## 部署")).toEqual([
      { id: "安装", text: "安装", level: 2, line: 0, legacyId: "section" },
      { id: "配置", text: "配置", level: 2, line: 2, legacyId: "section-1" },
      { id: "部署", text: "部署", level: 2, line: 4, legacyId: "section-2" },
    ]);
    // `section` is the anchor of the second heading now, so the first one's old anchor is no clue.
    expect(headingsOf("## 安装\n\n## Section")).toEqual([
      { id: "安装", text: "安装", level: 2, line: 0 },
      { id: "section", text: "Section", level: 2, line: 2, legacyId: "section-1" },
    ]);
  });

  it("numbers repeated anchors as github-slugger does, never giving two headings one anchor", () => {
    expect(headingsOf("## a\n## a\n## a-1").map((heading) => heading.id)).toEqual([
      "a",
      "a-1",
      "a-1-1",
    ]);
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom("a", "a-1", "安装", "!!", "[#a]", "b [#a-1]", "x [!toc]"), {
          maxLength: 12,
        }),
        (texts) => {
          const ids = headingsOf(texts.map((text) => `## ${text}`).join("\n")).map(
            (heading) => heading.id,
          );
          const chosen = texts.filter((text) => text.includes("[#")).length;
          // Anchors the author chose may repeat; every other anchor is the only one of its kind.
          expect(new Set(ids).size).toBeGreaterThanOrEqual(ids.length - chosen);
        },
      ),
    );
  });

  it("never makes an anchor with whitespace or upper case", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const slug = headingSlug(text);
        expect(slug).toBe(slug.toLowerCase());
        expect(/\s/.test(slug)).toBe(false);
      }),
    );
  });

  it("reads the headings outside code fences and numbers a repeated anchor", () => {
    const markdown = [
      "# Title",
      "```bash",
      "# not a heading",
      "```",
      "## Setup",
      "text",
      "~~~",
      "## also not",
      "~~~",
      "## Setup",
      "### [Link](x.md) heading ###",
    ].join("\n");
    expect(headingsOf(markdown)).toEqual([
      { id: "title", text: "Title", level: 1, line: 0 },
      { id: "setup", text: "Setup", level: 2, line: 4 },
      { id: "setup-1", text: "Setup", level: 2, line: 9 },
      { id: "link-heading", text: "Link heading", level: 3, line: 10 },
    ]);
  });

  it("ignores a fence that a shorter fence cannot close", () => {
    expect(headingsOf("````\n```\n## inside\n````\n## outside")).toEqual([
      { id: "outside", text: "outside", level: 2, line: 4 },
    ]);
  });

  it.each([
    ["# Title", 1, "Title"],
    ["###### Deep", 6, "Deep"],
    ["## Closed ##", 2, "Closed"],
    ["## Hash #in text", 2, "Hash #in text"],
    ["#\tTabbed\t", 1, "Tabbed"],
    ["# [a link](https://x.dev) and `code`", 1, "a link and code"],
    ["# [one](a) [two](b)", 1, "one two"],
    ["# [open and (never closed", 1, "[open and (never closed"],
    ["# [text] then (parens)", 1, "[text] then (parens)"],
    ["# [a]( unclosed", 1, "[a]( unclosed"],
    ["# ##", 1, "#"],
  ])("reads the heading line %j", (line, level, text) => {
    expect(headingsOf(line)).toMatchObject([{ level, text, line: 0 }]);
  });

  it.each([
    // Blanks and then a line break after the `#`: the last blank that is no line break, the first
    // being the space the heading needs, as the regular expression `^(#{1,6})\s+(.+?)\s*#*\s*$` read it.
    ["#  ", 1, " "],
    ["##\t\t", 2, "\t"],
    ["#  \r", 1, " "],
    ["# \t\r", 1, "\t"],
    ["#   \r\r", 1, " "],
    ["#\u2028 ", 1, " "],
  ])(
    "reads the line %j, which holds only blanks, as a heading of the text %j",
    (line, level, text) => {
      expect(headingsOf(line)).toMatchObject([
        { level, text: text === undefined ? "" : text, line: 0 },
      ]);
    },
  );

  it.each(["# \r", "#\r\r", "# \r\r"])(
    "does not read %j as a heading, for no blank is left to be its text",
    (line) => {
      expect(headingsOf(line)).toEqual([]);
    },
  );

  it("reads every one-line text the way the regular expression it replaced read it", () => {
    const old = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
    const piece = fc.constantFrom("#", " ", "\t", "\r", " ", " ", "a", "b c", " ");
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 12 }), (pieces) => {
        const line = pieces.join("");
        const match = old.exec(line);
        const found = headingsOf(line);
        // `.` does not match a line terminator, so the old expression also refused such a text.
        if (match === null) {
          expect(found).toEqual([]);
        } else {
          expect(found.map((h) => [h.level, h.text])).toEqual([[match[1]?.length, match[2]]]);
        }
      }),
      { numRuns: 5000 },
    );
  });

  it.each(["####### seven", "#nospace", "plain text", "", "#", "# "])(
    "does not read %j as a heading",
    (line) => {
      expect(headingsOf(line)).toEqual([]);
    },
  );

  it("reads a long line of repeated characters in a single pass", () => {
    const started = performance.now();
    for (const line of [
      `# ${"[".repeat(50_000)}`,
      `# ${"[\\".repeat(50_000)}`,
      `# ${"[](".repeat(30_000)}`,
      `#${"\t".repeat(50_000)}x${"\t".repeat(50_000)}`,
      `${"-".repeat(50_000)}!`,
    ]) {
      headingsOf(line);
      headingSlug(line);
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
