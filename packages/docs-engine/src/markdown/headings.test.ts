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
