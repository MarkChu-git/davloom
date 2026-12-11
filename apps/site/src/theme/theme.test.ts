import { describe, expect, it } from "vitest";
import { davloomSiteTheme } from "./davloom-site";
import { siteTheme } from "./site-source";

const FONT_TOKENS = ["--font-family-body", "--font-family-heading", "--font-family-code"] as const;

describe("the site theme", () => {
  it("is the Davloom theme with Geist for text and headings and Geist Mono for code", () => {
    expect(siteTheme.name).toBe("davloom-site");
    expect(davloomSiteTheme.name).toBe("davloom-site");
    expect(String(davloomSiteTheme.tokens["--font-family-body"])).toMatch(/^"Geist Variable", /);
    expect(String(davloomSiteTheme.tokens["--font-family-heading"])).toMatch(/^"Geist Variable", /);
    expect(String(davloomSiteTheme.tokens["--font-family-code"])).toMatch(
      /^"Geist Mono Variable", /,
    );
  });

  it.each(FONT_TOKENS)("keeps a generic fallback after the web font in %s", (token) => {
    expect(String(davloomSiteTheme.tokens[token])).toMatch(/(sans-serif|monospace)$/);
  });

  it("gives the same tokens in the source and in the build, so a stale build shows up here", () => {
    for (const token of FONT_TOKENS) {
      expect(String(davloomSiteTheme.tokens[token])).toBe(String(siteTheme.tokens?.[token]));
    }
  });
});

/** A color in a theme value: `#rrggbb` or `#rrggbbaa`, as red, green, blue and alpha from 0 to 1. */
type Rgba = readonly [number, number, number, number];
const hex = (text: string): Rgba => {
  const value = text.replace("#", "");
  const part = (at: number) => Number.parseInt(value.slice(at, at + 2), 16) / 255;
  return [part(0), part(2), part(4), value.length === 8 ? part(6) : 1];
};
/** `top` drawn over the opaque `bottom`, with `top`'s alpha times `share`. */
const over = (top: Rgba, bottom: Rgba, share = 1): Rgba => {
  const alpha = top[3] * share;
  const channel = (at: 0 | 1 | 2) => top[at] * alpha + bottom[at] * (1 - alpha);
  return [channel(0), channel(1), channel(2), 1];
};
const luminance = (color: Rgba) =>
  [0.2126, 0.7152, 0.0722].reduce((sum, weight, at) => {
    const channel = color[at] ?? 0;
    const linear = channel <= 0.039_28 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return sum + weight * linear;
  }, 0);
const contrast = (a: Rgba, b: Rgba) => {
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
};

/** A token's color in a mode, from its `light-dark(light, dark)` value, following `var()`. */
const tokenColor = (token: string, mode: 0 | 1): Rgba => {
  const tokens: Readonly<Record<string, unknown>> = siteTheme.tokens ?? {};
  const raw = tokens[token];
  const value = typeof raw === "string" ? raw : "";
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  if (reference?.[1] !== undefined) return tokenColor(reference[1], mode);
  const pair = /^light-dark\((#[\da-f]+), (#[\da-f]+)\)$/i.exec(value);
  if (pair === null) throw new Error(`${token} is ${value}, not a pair of colors`);
  return hex(pair[mode + 1] ?? "");
};

const SYNTAX_TOKENS = Object.keys(siteTheme.tokens ?? {}).filter((token) =>
  /^--color-syntax-(?!background|added|removed|diff)/.test(token),
);

describe.each([
  ["light", 0],
  ["dark", 1],
] as const)("the colors of code in %s mode", (_mode, mode) => {
  const surface = tokenColor("--color-background-muted", mode);
  // The lines a code block draws: plain, marked, and added and removed in a diff (Astryx mixes a
  // quarter of the status color into the block's surface).
  const backgrounds = {
    plain: surface,
    marked: tokenColor("--color-accent-muted", mode),
    added: over(tokenColor("--color-success-muted", mode), surface, 0.25),
    removed: over(tokenColor("--color-error-muted", mode), surface, 0.25),
  };

  it.each(SYNTAX_TOKENS)("keeps %s at 4.5:1 or more on every line", (token) => {
    for (const [line, background] of Object.entries(backgrounds)) {
      expect({ line, ratio: contrast(tokenColor(token, mode), background) >= 4.5 }).toEqual({
        line,
        ratio: true,
      });
    }
  });
});
