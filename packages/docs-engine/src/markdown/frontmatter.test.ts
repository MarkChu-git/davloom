import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { escapeMarkdownText, splitFrontmatter, withFrontmatter } from "./frontmatter";
import { headingsOf } from "./headings";

/** The ASCII characters Markdown reads most often, one by one. */
const ASCII_MARKS = "`*_{}[]()<>&\\#$~!|-+=. ".split("");

describe("splitFrontmatter", () => {
  it.each([
    ["no block", "# Title\n\nText", {}, 0],
    ["a bare value", "---\ntitle: Files\n---\nText", { title: "Files" }, 3],
    [
      "double quotes",
      '---\ntitle: "A \\"quoted\\" title"\n---\n',
      { title: 'A "quoted" title' },
      3,
    ],
    ["single quotes", "---\ntitle: 'It''s here'\n---\n", { title: "It's here" }, 3],
    ["a lone quote", "---\ntitle: '\n---\n", { title: "'" }, 3],
    ["a comment after the value", "---\ntitle: Files # the page\n---\n", { title: "Files" }, 3],
    ["a comment line", "---\n# note\ntitle: Files\n---\n", { title: "Files" }, 4],
    ["an empty value", "---\ntitle:\n---\n", {}, 3],
    ["a block value", "---\ndescription: |\n  two\n  lines\n---\n", {}, 5],
    ["a list and a map", "---\ntags: [a, b]\nmeta: {a: 1}\n---\n", {}, 4],
    ["an anchor and an alias", "---\na: &x one\nb: *x\n---\n", {}, 4],
    ["an indented line", "---\nlist:\n  - one\n\ttab: two\n---\n", {}, 5],
    ["no key", "---\n: value\nno colon\n---\n", {}, 4],
    ["a blank line", "---\n\ntitle: Files\n---\n", { title: "Files" }, 4],
    ["trailing blanks on the fences", "---  \ntitle: Files\n---\t\n", { title: "Files" }, 3],
    ["no closing fence", "---\ntitle: Files\nText", {}, 0],
    ["a fence that is not first", "\n---\ntitle: Files\n---\n", {}, 0],
  ])("reads %s", (_name, source, data, lines) => {
    const split = splitFrontmatter(source);
    expect(split.data).toEqual(data);
    expect(split.lines).toBe(lines);
    expect(split.body).toBe(lines === 0 ? source : source.split("\n").slice(lines).join("\n"));
  });
});

describe("withFrontmatter", () => {
  it.each([
    ["no block", "Text", "Text"],
    [
      "a title and a description",
      "---\ntitle: Files\ndescription: About files.\n---\nText",
      "# Files\n\nAbout files.\n\nText",
    ],
    ["a title only", "---\ntitle: Files\n---\nText", "# Files\n\n\nText"],
    ["a description only", "---\ndescription: About files.\n---\nText", "About files.\n\n\nText"],
    ["neither", "---\nother: x\n---\nText", "\n\n\nText"],
    ["a page with its own heading", "---\ntitle: Files\n---\n# Own\nText", "\n\n\n# Own\nText"],
    ["a heading with a tab", "---\ntitle: Files\n---\n#\tOwn", "\n\n\n#\tOwn"],
    [
      "a heading inside a fence",
      "---\ntitle: Files\n---\n```md\n# Not this\n```\n~~~\n# Nor this\n~~~",
      "# Files\n\n\n```md\n# Not this\n```\n~~~\n# Nor this\n~~~",
    ],
    [
      "a tilde inside a backtick fence",
      "---\ntitle: T\n---\n```\n~~~\n# x\n```",
      "# T\n\n\n```\n~~~\n# x\n```",
    ],
  ])("writes %s", (_name, source, expected) => {
    expect(withFrontmatter(source)).toBe(expected);
  });

  it("keeps the title when a longer fence holds a shorter one with a # comment", () => {
    const source =
      "---\ntitle: My page\n---\n\nIntro\n\n````md example\n```bash\n# install the deps\nbun i\n```\n````\n";
    expect(withFrontmatter(source).split("\n")[0]).toBe("# My page");
  });

  it.each([
    ["Using <Tabs>", "Using \\<Tabs\\>"],
    [
      "{props.x} and *stars* _under_ `code` [x] & more",
      "\\{props.x\\} and \\*stars\\* \\_under\\_ \\`code\\` \\[x\\] \\& more",
    ],
    ["- not a list", "\\- not a list"],
    ["# not a heading", "\\# not a heading"],
    ["> not a quote", "\\> not a quote"],
    ["1. not a list", "1\\. not a list"],
    ["12) not a list", "12\\) not a list"],
    ["2026 is a year", "2026 is a year"],
    ["a - b + c", "a - b + c"],
    ["back\\slash", "back\\\\slash"],
    ["Learn C#", "Learn C\\#"],
    ["Issue #", "Issue \\#"],
    ["Costs $5 or $6 ~~less~~", "Costs \\$5 or \\$6 \\~\\~less\\~\\~"],
  ])("writes %j so it shows as it is written", (text, escaped) => {
    expect(escapeMarkdownText(text)).toBe(escaped);
  });

  it("shows a title and description with Markdown or MDX in them as text", () => {
    const page = withFrontmatter("---\ntitle: Using <Tabs>\ndescription: Pass {props}.\n---\nBody");
    expect(page.split("\n").slice(0, 3)).toEqual(["# Using \\<Tabs\\>", "", "Pass \\{props\\}."]);
    expect(headingsOf(page)[0]?.text).toBe("Using <Tabs>");
  });

  it("gives back every title as it is written, as the page's first heading", () => {
    // Any one line of text, with the characters Markdown reads most often among the others.
    const unit = fc.oneof(
      fc.constantFrom(...ASCII_MARKS, "[l](u)", "`code`", "&amp;", "[#x]", "[!toc]"),
      fc.string({ unit: "grapheme", maxLength: 3 }),
    );
    fc.assert(
      fc.property(fc.array(unit, { maxLength: 12 }), (units) => {
        const title = units.join("").replaceAll(/[\n\r\u2028\u2029]/g, "");
        fc.pre(title.trim() !== "");
        const page = withFrontmatter(`---\ntitle: '${title.replaceAll("'", "''")}'\n---\nBody`);
        expect(headingsOf(page)[0]?.text).toBe(title.trim());
      }),
      { numRuns: 2000 },
    );
  });

  it("keeps every line after the block where it was, when the header fits in the block", () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[a-z ]{0,12}$/), { minLength: 1, maxLength: 6 }),
        fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,20}$/),
        (body, title) => {
          const source = `---\ntitle: ${title}\nextra: 1\nmore: 2\n---\n${body.join("\n")}`;
          const lines = withFrontmatter(source).split("\n");
          expect(lines.slice(5)).toEqual(body);
          expect(lines[0]).toBe(`# ${title.trimEnd()}`);
        },
      ),
    );
  });
});
