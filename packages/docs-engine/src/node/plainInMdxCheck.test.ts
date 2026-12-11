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

/** Every file made plain reads in MDX as on its own page, with no JSX. */
const readsTheSame = fc.property(fc.array(piece, { maxLength: 10 }), (pieces) => {
  const markdown = pieces.join("");
  const plain = plainInMdx(markdown);
  if (typeof plain !== "string") return;
  expect(checkPlainInMdx(markdown, plain)).toBeUndefined();
});

/** Pieces with formulas and dollar signs, whose backticks MDX could read as code. */
const formulaPiece = fc.constantFrom(
  // Blanks around them keep these formulas: a `$` beside another could leave the backtick lone,
  // which is left out above.
  " $a`b$ ",
  " $a``b$ ",
  "$x^{2}$",
  "$a$",
  "$5",
  "\\$7",
  // A lone backtick is left out, as above.
  "\n\n$$\na`b\n$$\n\n",
  "\n\n$$ c`d $$\n\n",
  "\n$$\n",
);

describe("checkPlainInMdx", () => {
  it("finds that every file made plain reads in MDX as on its own page, with no JSX", () => {
    fc.assert(readsTheSame, { numRuns: 300 });
  });

  it("finds so for files with formulas, whose backticks are left bare", () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(piece, formulaPiece), { maxLength: 10 }), (pieces) => {
        const markdown = pieces.join("");
        const plain = plainInMdx(markdown);
        if (typeof plain !== "string") return;
        expect(checkPlainInMdx(markdown, plain)).toBeUndefined();
      }),
      { numRuns: 300 },
    );
  });

  it("finds so for the files a run once found otherwise", () => {
    // A backtick left bare before a container, which MDX closed on a line after it (CI, seed
    // 1201519406), and a code span MDX ended at a comment that starts a line.
    fc.assert(readsTheSame, { seed: 1201519406, path: "246:2:11:13", endOnFailure: true });
    fc.assert(readsTheSame, { seed: 1201519406, numRuns: 300 });
    for (const pieces of [
      [
        "`` a ` <b> ``",
        "`{code}`",
        '\n:::warning{title="Before <you> delete"}\nInside {x}.\n:::\n',
        "`` a ` <b> ``",
      ],
      ["`` a ` <b> ``", "`{code}`", "\n", "<!-- note -->", "`` a ` <b> ``"],
      ["`{code}`", "`` a ` <b> ``", "\n:::tip[Read <this>]\nTip.\n:::\n", "`` a ` <b> ``"],
      ["`` a ` <b> ``", '\n:::tabs\n:::tab{title="macOS"}\nOpen.\n:::\n:::\n', "`{code}`"],
    ]) {
      const markdown = pieces.join("");
      const plain = plainInMdx(markdown);
      if (typeof plain === "string")
        expect(checkPlainInMdx(markdown, plain), markdown).toBeUndefined();
    }
  });

  it("finds so for a container line with no close, which both read as text", () => {
    const markdown = ":::tip\nA {x} `b`";
    const plain = plainInMdx(markdown);
    expect(plain).toBe(":::tip\nA \\{x\\} `b`");
    expect(checkPlainInMdx(markdown, typeof plain === "string" ? plain : "")).toBeUndefined();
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
    [
      "a code span that MDX reads across a container's close",
      ":::tip\n`a\n:::\n<b>`",
      ":::tip\n`a\n:::\n<b>`",
      1,
      "differently",
    ],
    [
      "a container line not given back as written",
      ":::tip{x}\nA\n:::",
      ":::tip\\{y\\}\nA\n:::",
      1,
      "differently",
    ],
  ])("finds %s, at its line", (_, original, plain, line, reason) => {
    const found = checkPlainInMdx(original, plain);
    expect(found?.line).toBe(line);
    expect(found?.reason).toContain(reason);
  });
});
