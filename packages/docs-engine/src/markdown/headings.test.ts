import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { headingSlug, headingsOf } from "./headings";

describe("headingSlug and headingsOf", () => {
  it.each([
    ["Deploy with the button", "deploy-with-the-button"],
    ["Limits of the Free plan", "limits-of-the-free-plan"],
    ["`wrangler.jsonc` and D1", "wrangler-jsonc-and-d1"],
    ["What's new?", "whats-new"],
    ["  Spaces   inside  ", "spaces-inside"],
    ["Cloudflare Workers, by hand", "cloudflare-workers-by-hand"],
    ["简体中文 Chinese", "chinese"],
    ["简体中文", ""],
  ])("makes the anchor of %j", (text, slug) => {
    expect(headingSlug(text)).toBe(slug);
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
