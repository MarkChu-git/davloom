import { describe, expect, it } from "vitest";
import { hasMath, loadMathFor, mathEngine } from "./math";

describe("hasMath", () => {
  it.each([
    ["Inline $x^2$ here", true],
    ["$$\\frac{a}{b}$$", true],
    ["It costs 5 dollars.", false],
    ["A shell line: $ bun install", false],
    ["Pay $5 now", false],
    ["```math\nx^2\n```", true],
    ["Text\n\n  ~~~math\nx\n~~~", true],
    ["```mathematica\nx\n```", false],
    ["", false],
  ])("reads %j as %j", (markdown, expected) => {
    expect(hasMath(markdown)).toBe(expected);
  });
});

describe("loadMathFor", () => {
  it("loads the engine only for Markdown that has a formula", async () => {
    await loadMathFor("No formula here.");
    expect(mathEngine()).toBeUndefined();
    await loadMathFor("Here is $x$.");
    expect(mathEngine()?.renderToString("x")).toContain("katex-mathml");
  });
});
