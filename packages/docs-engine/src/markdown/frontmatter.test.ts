import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { splitFrontmatter, withFrontmatter } from "./frontmatter";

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
