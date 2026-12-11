import { describe, expect, it } from "vitest";
import { suggestionsFor } from "./notFoundSuggestions";

// The pages the not-found page offers for a mistyped address of the site.

describe("the pages a mistyped address may have meant", () => {
  it.each([
    ["/docs/dockr", "en", "/docs/deployment/docker"],
    ["/zh/docs/dockr", "zh-CN", "/zh/docs/deployment/docker"],
    ["/docs/securty", "en", "/docs/security"],
    ["/docs/rollback", "en", "/docs/deployment/release"],
    ["/docs/writing/mdxx", "en", "/docs/writing/mdx"],
    ["/zh/docs/writing/mdxx", "zh-CN", "/zh/docs/writing/mdx"],
    ["/zh/docs/%E9%83%A8%E7%BD%B2%E6%8C%87%E5%8D%97", "zh-CN", "/zh/docs/quickstart"],
  ] as const)("for %s in %s start with %s", (pathname, locale, href) => {
    expect(suggestionsFor(pathname, locale)[0]?.href).toBe(href);
  });

  it("are named and described in the language being read", () => {
    const [english] = suggestionsFor("/docs/dockr", "en");
    const [chinese] = suggestionsFor("/zh/docs/dockr", "zh-CN");
    expect(english?.label).toBe("Docker");
    expect(english?.description).not.toBe(chinese?.description);
    expect(chinese?.description).toMatch(/\p{Script=Han}/u);
  });

  it("are none for an address of the site's own words alone, or of no page", () => {
    expect(suggestionsFor("/docs/", "en")).toEqual([]);
    expect(suggestionsFor("/zh/docs", "zh-CN")).toEqual([]);
    expect(suggestionsFor("/docs/qqqqqqqq", "en")).toEqual([]);
  });

  it("find Chinese labels from a word typed in Chinese, as the browser sends it or not", () => {
    const typed = suggestionsFor("/zh/docs/部署", "zh-CN");
    expect(typed.length).toBeGreaterThan(0);
    for (const found of typed) expect(found.label).toContain("部署");
    expect(suggestionsFor("/zh/docs/%E9%83%A8%E7%BD%B2", "zh-CN")).toEqual(typed);
  });

  it("do not stop at a broken percent escape", () => {
    expect(suggestionsFor("/docs/%E9%8", "en")).toEqual([]);
    expect(suggestionsFor("/docs/%E9%8/dockr", "en")[0]?.href).toBe("/docs/deployment/docker");
  });

  it("are at most three", () => {
    expect(suggestionsFor("/docs/deployment", "en").length).toBeLessThanOrEqual(3);
  });
});
