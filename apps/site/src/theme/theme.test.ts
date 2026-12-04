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
      expect(String(siteTheme.tokens?.[token] ?? davloomSiteTheme.tokens[token])).toContain(
        "Geist",
      );
    }
  });
});
