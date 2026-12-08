import { siGnubash, siTypescript } from "simple-icons";
import { describe, expect, it } from "vitest";
import { languageOf, logoColor, luminance } from "./languageIcons";

describe("languageOf", () => {
  it.each([
    ["bash", "Bash", siGnubash],
    ["sh", "Bash", siGnubash],
    ["Shell", "Bash", siGnubash],
    ["zsh", "Bash", siGnubash],
    ["ts", "TypeScript", siTypescript],
    ["TypeScript", "TypeScript", siTypescript],
    ["yml", "YAML", undefined],
    ["md", "Markdown", undefined],
    ["c++", "C++", undefined],
    ["caddyfile", "Caddyfile", undefined],
    ["nginx", "nginx", undefined],
  ])("%s is %s", (word, name, icon) => {
    const language = languageOf(word);
    expect(language?.name).toBe(name);
    expect(language?.icon).toBeDefined();
    if (icon !== undefined) expect(language?.icon).toBe(icon);
  });

  it.each([undefined, "", "text", "TXT", "plaintext"])("%s names no language", (word) => {
    expect(languageOf(word)).toBeUndefined();
  });

  it("keeps the word of a language it has no logo for", () => {
    expect(languageOf("brainfuck")).toEqual({ name: "brainfuck" });
  });
});

describe("luminance", () => {
  it.each([
    ["000000", 0],
    ["FFFFFF", 1],
    ["FF0000", 0.2126],
    ["00FF00", 0.7152],
    ["0000FF", 0.0722],
  ])("%s is %s", (hex, expected) => {
    expect(luminance(hex)).toBeCloseTo(expected, 3);
  });
});

describe("logoColor", () => {
  it("draws a near-black logo in the text color", () => {
    expect(logoColor("000000")).toBe("var(--color-text-primary)");
  });
  it("draws any other logo in its own color, toward the text color", () => {
    expect(logoColor("F7DF1E")).toBe("color-mix(in srgb, #F7DF1E 78%, var(--color-text-primary))");
  });
});
