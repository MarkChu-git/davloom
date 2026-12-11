/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { SitePage } from "./config";
import { editDistance, suggestPages, wordsOf } from "./suggest";

// The pages a missing address may have meant.

const page = (slug: string, label: string): SitePage => ({
  slug,
  file: `docs/${slug}.md`,
  label,
  description: "",
});

const PAGES: readonly SitePage[] = [
  page("introduction", "Introduction"),
  page("deployment/cloudflare", "Deploy on Cloudflare"),
  page("deployment/docker", "Docker"),
  page("deployment/release", "Releases and rollback"),
  page("architecture", "Architecture"),
  page("writing/code", "Files and code blocks"),
];

/** The edit distance by its definition, for the property below. */
const levenshtein = (a: string, b: string): number => {
  const known = new Map<string, number>();
  const distance = (i: number, j: number): number => {
    if (i === 0) return j;
    if (j === 0) return i;
    const key = `${i},${j}`;
    const found = known.get(key);
    if (found !== undefined) return found;
    const value = Math.min(
      distance(i - 1, j) + 1,
      distance(i, j - 1) + 1,
      distance(i - 1, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1),
    );
    known.set(key, value);
    return value;
  };
  return distance(a.length, b.length);
};

describe("the words of an address or a label", () => {
  it.each([
    ["/docs/deployment/docker", ["docs", "deployment", "docker"]],
    ["Deploy on Cloudflare", ["deploy", "on", "cloudflare"]],
    ["/zh/docs/部署指南", ["zh", "docs", "部署指南"]],
    ["--a1--b2--", ["a1", "b2"]],
    ["", []],
    ["///", []],
    [`/${"x".repeat(50)}/y`, ["x".repeat(40), "y"]],
  ])("of %j are %j", (text, words) => {
    expect(wordsOf(text)).toEqual(words);
  });

  it("are letters and digits, in lower case, at most 40 characters each", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (text) => {
        for (const word of wordsOf(text)) {
          expect(word.length).toBeGreaterThan(0);
          expect(Array.from(word).length).toBeLessThanOrEqual(40);
          expect(word).toBe(word.toLowerCase());
          expect(/^[\p{L}\p{N}]+$/u.test(word)).toBe(true);
        }
      }),
    );
  });
});

describe("the edit distance", () => {
  it.each([
    ["dockr", "docker", 1, 1],
    ["docker", "docker", 1, 0],
    ["kitten", "sitting", 3, 3],
    ["kitten", "sitting", 2, 3],
    ["a", "abcdef", 2, 3],
    ["", "ab", 2, 2],
    ["abc", "xyz", 1, 2],
  ])("from %j to %j within %i is %i", (a, b, limit, distance) => {
    expect(editDistance(a, b, limit)).toBe(distance);
  });

  it("is the edit distance when it is within the limit, and one past the limit otherwise", () => {
    const word = fc.string({ unit: fc.constantFrom("a", "b", "c", "d"), maxLength: 9 });
    fc.assert(
      fc.property(word, word, fc.integer({ min: 0, max: 4 }), (a, b, limit) => {
        const exact = levenshtein(a, b);
        expect(editDistance(a, b, limit)).toBe(exact <= limit ? exact : limit + 1);
      }),
    );
  });
});

describe("the pages a missing address may have meant", () => {
  const slugs = (pathname: string, options?: Parameters<typeof suggestPages>[2]) =>
    suggestPages(PAGES, pathname, { ignore: ["docs", "zh"], ...options }).map((p) => p.slug);

  it.each([
    // A slip of the keyboard.
    ["/docs/dockr", ["deployment/docker"]],
    // A word of a label.
    ["/docs/rollback", ["deployment/release"]],
    // The start of a longer word, and the words of the address the docs live at count for none.
    ["/zh/docs/archi", ["architecture"]],
    // Every page whose words have the address's words, the nearest first, ties in sidebar order.
    [
      "/docs/deployment/cloudflare",
      ["deployment/cloudflare", "deployment/docker", "deployment/release"],
    ],
    // Two slips in a long word.
    ["/docs/architecure", ["architecture"]],
    // Words too short to be a slip match only exactly.
    ["/docs/cod", []],
    ["/docs/code", ["writing/code"]],
    ["/docs/", []],
    ["/docs/zzzzzz", []],
  ])("for %s are %j", (pathname, expected) => {
    expect(slugs(pathname)).toEqual(expected);
  });

  it("are at most as many as asked for", () => {
    expect(slugs("/deployment", { limit: 1 })).toEqual(["deployment/cloudflare"]);
    expect(slugs("/deployment", { limit: 0 })).toEqual([]);
  });

  it("are found by the label in the language being read", () => {
    const labelOf = (p: SitePage) => (p.slug === "deployment/docker" ? "容器部署" : p.label);
    expect(slugs("/zh/docs/容器部署", { labelOf })).toEqual(["deployment/docker"]);
  });

  it("are none when every word of the address is ignored, in any case", () => {
    expect(suggestPages(PAGES, "/DOCS/Docker", { ignore: ["Docs", "DOCKER"] })).toEqual([]);
    expect(suggestPages(PAGES, "/docker")).toEqual([PAGES[2]]);
  });

  it("are pages of the list, each once, at most the limit, for any address", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), fc.integer({ min: 0, max: 8 }), (path, limit) => {
        const found = suggestPages(PAGES, path, { limit });
        expect(found.length).toBeLessThanOrEqual(limit);
        expect(new Set(found).size).toBe(found.length);
        for (const p of found) expect(PAGES).toContain(p);
      }),
    );
  });

  it("reads only the start of a very long address", () => {
    expect(suggestPages(PAGES, `/${"a".repeat(300)}/docker`)).toEqual([]);
  });
});
