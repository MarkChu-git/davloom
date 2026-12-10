import { cleanup, render } from "@testing-library/react";
import * as fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { checkPlainInMdx } from "../node/plainInMdxCheck";
import { DocMarkdown } from "./DocMarkdown";
import { plainInMdx } from "./plainInMdx";

afterEach(cleanup);

const html = (source: string): string => {
  const { container, unmount } = render(
    <DocsEngineProvider locale="en">
      <DocMarkdown source={source} />
    </DocsEngineProvider>,
  );
  // React numbers the ids it makes for each render; they are no part of what the page shows.
  const out = container.innerHTML.replaceAll(/_r_[\da-z]+_/g, "_r_");
  unmount();
  return out;
};

/** The Markdown an MDX page gets for a piece of an included Markdown file. */
const MARKDOWN_PIECE = fc.constantFrom(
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
  "`unclosed {",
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
);

describe("plainInMdx", () => {
  it.each([
    ["A {x} and <b>y</b>.", "A \\{x\\} and \\<b>y\\</b>."],
    ["`{code}` and {text}", "`{code}` and \\{text\\}"],
    ["``a ` {b}`` {c}", "``a ` {b}`` \\{c\\}"],
    ["\\`{x}\\`", "\\`\\{x\\}\\`"],
    ["Already \\{escaped\\} and \\\\{not}", "Already \\{escaped\\} and \\\\\\{not\\}"],
    ["```\n{a} <b>\n```\n{c}", "```\n{a} <b>\n```\n\\{c\\}"],
    ["```\n```js\n{inside}\n```\n{after}", "```\n```js\n{inside}\n```\n\\{after\\}"],
    ["<!-- comment -->", "\\<!-- comment -->"],
    ["Pay $5 for it", "Pay $5 for it"],
    ["Plain text", "Plain text"],
  ])("writes %j as %j", (markdown, plain) => {
    expect(plainInMdx(markdown)).toBe(plain);
  });

  it.each([
    ["Pay $x^{2}$ now.", 1, "a formula"],
    ["Fine.\n\n$$\nx^{2}\n$$", 4, "a formula"],
    ["$$ a {b} $$", 1, "a formula"],
    ["Costs $5 for {x}", 1, "a dollar sign"],
    ["[a](<b c>) and {x}", 1, "angle brackets"],
  ])("refuses %j at line %d, saying why", (markdown, line, reason) => {
    const result = plainInMdx(markdown);
    expect(result).toMatchObject({ line });
    expect(typeof result === "string" ? "" : result.reason).toContain(reason);
  });

  it("shows what the file shows on its own page, or the build stops: never another page", () => {
    fc.assert(
      fc.property(fc.array(MARKDOWN_PIECE, { maxLength: 10 }), (pieces) => {
        const markdown = pieces.join("");
        const plain = plainInMdx(markdown);
        // A file the build refuses, here or by the check it runs, never reaches a page.
        if (typeof plain !== "string" || checkPlainInMdx(markdown, plain) !== undefined) return;
        expect(html(plain)).toBe(html(markdown));
      }),
      { numRuns: 100 },
    );
  }, 60_000);

  it("keeps a code span that runs over two lines of a paragraph as code", () => {
    expect(plainInMdx("`a {\nb}` and {c}")).toBe("`a {\nb}` and \\{c\\}");
    expect(plainInMdx("`a {\n\nb}`")).toBe("`a \\{\n\nb\\}`");
  });
});
