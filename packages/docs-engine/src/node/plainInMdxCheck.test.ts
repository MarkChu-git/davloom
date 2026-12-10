import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { plainInMdx } from "../markdown/plainInMdx";
import { checkPlainInMdx } from "./plainInMdxCheck";

const piece = fc.constantFrom(
  "text",
  " ",
  "{1+1}",
  "{x}",
  "}",
  "<b>bold</b>",
  "<Tabs>",
  "<!-- note -->",
  "<https://example.com>",
  "a < b",
  "\\{kept\\}",
  "\\<kept",
  "`{code}`",
  "`` a ` <b> ``",
  "\\`{not code}\\`",
  // An unclosed backtick is left out: one that a later line closes can make a code span that a
  // line MDX reads as a tag would end, and then no escaping reads the same, so the build stops.
  "[link](https://example.com)",
  "**bold {x}**",
  "&amp; &#123;",
  "\n",
  "\n\n",
  "\n```\n{fenced} <b>\n```\n",
  "\n~~~js\nconst a = {b: 1};\n~~~\n",
  "\n## Heading {x} <y>\n",
  "\n- item {x}\n",
  "\n> quote <q>\n",
  "\n> a `x\n> {y}` z\n",
  '\n:::warning{title="Before <you> delete"}\nInside {x}.\n:::\n',
  '\n:::tabs\n:::tab{title="macOS"}\nOpen.\n:::\n:::\n',
  "\n:::tip[Read <this>]\nTip.\n:::\n",
);

describe("checkPlainInMdx", () => {
  it("finds that every file made plain reads in MDX as on its own page, with no JSX", () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 10 }), (pieces) => {
        const markdown = pieces.join("");
        const plain = plainInMdx(markdown);
        if (typeof plain !== "string") return;
        expect(checkPlainInMdx(markdown, plain)).toBeUndefined();
      }),
      { numRuns: 300 },
    );
  });

  it.each([
    ["an expression left as it is", "A\n\nB {x}", "A\n\nB {x}", 3, "as code"],
    ["a tag left as it is", "<Tabs />", "<Tabs />", 1, "as code"],
    ["text MDX cannot parse", "A {broken", "A {broken", 1, "cannot read"],
    ["a backslash put inside code", "`{x}`", "`\\{x\\}`", 1, "differently"],
    ["a line lost", "A\n\nB", "A", 3, "differently"],
    [
      "a code span that MDX would end at a tag",
      "`unclosed {\n<https://example.com>\\`x\\`",
      "`unclosed {\n<https://example.com>\\`x\\`",
      2,
      "",
    ],
  ])("finds %s, at its line", (_, original, plain, line, reason) => {
    const found = checkPlainInMdx(original, plain);
    expect(found?.line).toBe(line);
    expect(found?.reason).toContain(reason);
  });
});
