import { cleanup, render } from "@testing-library/react";
import * as fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { checkPlainInMdx } from "../node/plainInMdxCheck";
import { DocMarkdown } from "./DocMarkdown";
import { directivesInMdx, plainInMdx } from "./plainInMdx";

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
  "\n> a `x\n> {y}` z\n",
  '\n:::warning{title="Before <you> delete"}\nInside {x}.\n:::\n',
  '\n:::tabs\n:::tab{title="macOS"}\nOpen.\n:::\n:::\n',
  "\n:::tip[Read <this>]\nTip.\n:::\n",
  "\n:::files\n- src/\n  - {id}.ts\n  - <name>.md\n:::\n",
  "\n:::cards\n- [Use {x}](/a) — about <b>\n:::\n",
  "\n>\n",
  "\n> ---\n",
  "\n> ```\n> {q} <r>\n> ```\n",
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
        // The page gets the containers back as the engine reads them (`directivesInMdx`).
        expect(html(directivesInMdx(plain))).toBe(html(markdown));
      }),
      { numRuns: 100 },
    );
  }, 60_000);

  it("keeps a code span that runs over two lines of a paragraph as code", () => {
    expect(plainInMdx("`a {\nb}` and {c}")).toBe("`a {\nb}` and \\{c\\}");
    // A backtick that a blank line leaves unclosed is text, and written so.
    expect(plainInMdx("`a {\n\nb}`")).toBe("\\`a \\{\n\nb\\}\\`");
  });

  it("keeps a code span that runs over two lines of a quote as code", () => {
    expect(plainInMdx("> a `x\n> {y}` z {w}")).toBe("> a `x\n> {y}` z \\{w\\}");
    // A new block inside the quote starts its own paragraph.
    expect(plainInMdx("> a `x\n> - {y}`")).toBe("> a \\`x\n> - \\{y\\}\\`");
  });

  it.each([
    ["> a `x\n>\n> {y}`", "> a \\`x\n>\n> \\{y\\}\\`"],
    ["> a `x\n> ---\n> {y}`", "> a \\`x\n> ---\n> \\{y\\}\\`"],
    ["a `x\n===\n{y}`", "a \\`x\n===\n\\{y\\}\\`"],
    ["> a `x\n> ```\n> ```\n> {y}`", "> a \\`x\n> ```\n> ```\n> \\{y\\}\\`"],
    ["> ```\n> {z} <w>\n> ```\n> {v}", "> ```\n> {z} <w>\n> ```\n> \\{v\\}"],
  ])("ends a paragraph of a quote where Markdown ends it: %j", (markdown, plain) => {
    expect(plainInMdx(markdown)).toBe(plain);
    expect(checkPlainInMdx(markdown, plain)).toBeUndefined();
  });

  // MDX and the engine end these paragraphs at different lines (MDX reads a tag at the start of a
  // line, and a container line as text, either way), so a code span over them cannot mean the same
  // in both: the build stops.
  it.each(["> a `x\n> <b>\n> {y}`", ":::note[x `]\n`{y}`\n:::"])(
    "stops the build for %j, which MDX and the engine read apart",
    (markdown) => {
      const plain = plainInMdx(markdown);
      expect(typeof plain === "string" ? checkPlainInMdx(markdown, plain) : plain).toBeDefined();
    },
  );

  // The engine ends a paragraph at a container's lines, where MDX reads on: a backtick that opens
  // no code span in the engine's paragraph is written escaped, so MDX cannot close it in another.
  const B = "`";
  it.each([
    [
      [
        `${B}${B} a ${B} <b> ${B}${B}${B}{code}${B}`,
        ':::warning{title="Before <you> delete"}',
        "Inside {x}.",
        ":::",
        `${B}${B} a ${B} <b> ${B}${B}`,
      ],
      [
        String.raw`\`\` a ${B} <b> ${B}${B}${B}{code}${B}`,
        String.raw`:::warning\{title="Before \<you> delete"\}`,
        String.raw`Inside \{x\}.`,
        ":::",
        `${B}${B} a ${B} <b> ${B}${B}`,
      ],
    ],
    [
      [`a ${B}b`, ":::note{x}", `c${B} {d}`, ":::"],
      [String.raw`a \`b`, String.raw`:::note\{x\}`, String.raw`c\` \{d\}`, ":::"],
    ],
    [
      [`${B}${B} x`, ":::tip", `${B}${B} <b>`, ":::"],
      [String.raw`\`\` x`, ":::tip", String.raw`\`\` \<b>`, ":::"],
    ],
    [
      [":::tip", `${B}x`, ":::", `<b>${B}`],
      [":::tip", String.raw`\`x`, ":::", String.raw`\<b>\``],
    ],
    [
      [`x ${B}${B}${B} a ${B}${B} b`, ":::tip", `c ${B}${B} <d>`, ":::"],
      [String.raw`x \`\`\` a \`\` b`, ":::tip", String.raw`c \`\` \<d>`, ":::"],
    ],
    [
      [String.raw`\`${B} a`, ":::tip", `${B} <b>`, ":::"],
      [String.raw`\`\` a`, ":::tip", String.raw`\` \<b>`, ":::"],
    ],
  ])("reads %j as the engine does, across a container", (lines, plainLines) => {
    const markdown = lines.join("\n");
    const plain = plainLines.join("\n");
    expect(plainInMdx(markdown)).toBe(plain);
    expect(checkPlainInMdx(markdown, plain)).toBeUndefined();
    expect(html(directivesInMdx(plain))).toBe(html(markdown));
  });

  it.each([
    ["`` a ` <b> ```{code}`\n<!-- note -->`` a ` <b> ``", 2],
    ["a `b\n<?x` d", 2],
    ["a `b\n<i>` and <j>", 2],
    ["a `b\n<https://example.com>` c", 2],
    ["a `b\n<!-- c -->` d", 2],
    ["> a `x\n> <b>\n> {y}`", 2],
  ])("stops the build for %j, where MDX ends a code span at a tag", (markdown, line) => {
    expect(plainInMdx(markdown)).toMatchObject({ line });
  });

  it("keeps a code span over a line that starts with a tag MDX reads on past", () => {
    const markdown = "> a quote with `code {y}\n> <z>` over two lines";
    const plain = plainInMdx(markdown);
    expect(plain).toBe("> a quote with `code {y}\n> <z>` over two lines");
    expect(checkPlainInMdx(markdown, typeof plain === "string" ? plain : "")).toBeUndefined();
  });

  it("gives the engine a :::files or :::cards list as written", () => {
    const files = ":::files\n- src/\n  - {id}.ts\n  - <name>.md\n:::\nAfter {x}.";
    const plain = plainInMdx(files);
    expect(plain).toBe(":::files\n- src/\n  - \\{id\\}.ts\n  - \\<name>.md\n:::\nAfter \\{x\\}.");
    expect(directivesInMdx(typeof plain === "string" ? plain : "")).toBe(
      ":::files\n- src/\n  - {id}.ts\n  - <name>.md\n:::\nAfter \\{x\\}.",
    );
    // A container inside one, and its close, leave the list open.
    expect(directivesInMdx(":::cards\n:::x\n\\{a\\}\n:::\n- \\{b\\}\n:::\n\\{c\\}")).toBe(
      ":::cards\n:::x\n{a}\n:::\n- {b}\n:::\n\\{c\\}",
    );
    // An escape the author wrote, which the list shows, cannot be told from one added here.
    expect(plainInMdx(":::files\n- \\{id\\}.ts\n:::")).toMatchObject({ line: 2 });
  });

  it.each([
    [':::warning{title="Before <you> delete"}', ':::warning\\{title="Before \\<you> delete"\\}'],
    [':::tab{title="macOS"}', ':::tab\\{title="macOS"\\}'],
    [":::tip[Read <this>]", ":::tip[Read \\<this>]"],
    [":::note", ":::note"],
  ])(
    "writes the container line %j so MDX reads text and the engine gets it back",
    (line, plain) => {
      expect(plainInMdx(line)).toBe(plain);
      expect(directivesInMdx(plain)).toBe(line);
    },
  );

  it.each([":::tip\\{x\\}", ':::tip{title="a \\{ b"}'])(
    "refuses %j, which an MDX page could not keep apart from a container",
    (line) => {
      expect(plainInMdx(line)).toMatchObject({ line: 1 });
    },
  );

  it("gives back a container written with escaped braces only outside code", () => {
    const fence = "```";
    expect(directivesInMdx(`${fence}\n:::tip\\{x\\}\n${fence}\n:::tip\\{x\\}`)).toBe(
      `${fence}\n:::tip\\{x\\}\n${fence}\n:::tip{x}`,
    );
    expect(directivesInMdx("Text \\{x\\} and :::")).toBe("Text \\{x\\} and :::");
    expect(directivesInMdx("no colons \\{x\\}")).toBe("no colons \\{x\\}");
  });
});
