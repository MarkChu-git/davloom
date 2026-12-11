/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { SitePage } from "./config";
import { decodePath, editDistance, suggestPages, wordsOf } from "./suggest";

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
  page("writing", "Writing the docs"),
  page("writing/diagrams", "Diagrams and math"),
  page("writing/mdx", "Writing in MDX"),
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

describe("the address as a person typed it", () => {
  it.each([
    ["/zh/docs/%E9%83%A8%E7%BD%B2", "/zh/docs/部署"],
    ["/zh/docs/部署", "/zh/docs/部署"],
    ["/docs/%E9%8", "/docs/%E9%8"],
    ["/docs/%zz/%E9%83%A8", "/docs/%zz/部"],
    ["/a%2Fb", "/a/b"],
    ["", ""],
  ])("of %j is %j", (pathname, decoded) => {
    expect(decodePath(pathname)).toBe(decoded);
  });

  it("never throws, and reads at most the first 600 characters", () => {
    fc.assert(
      fc.property(
        fc.string({ unit: fc.constantFrom("%", "E", "9", "8", "/", "a"), maxLength: 900 }),
        (path) => {
          expect(decodePath(path).length).toBeLessThanOrEqual(600);
        },
      ),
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
    // Every page whose words have the address's words, the nearest first; of pages as near, the
    // one whose whole address is closest.
    [
      "/docs/deployment/cloudflare",
      ["deployment/cloudflare", "deployment/docker", "deployment/release"],
    ],
    ["/docs/deployment", ["deployment/docker", "deployment/release", "deployment/cloudflare"]],
    // A slip in a short word puts the page meant first, before its folder and its neighbours.
    ["/docs/writing/mdxx", ["writing/mdx", "writing/code", "writing"]],
    ["/docs/writing/mdc", ["writing/mdx", "writing/code", "writing"]],
    ["/docs/writing", ["writing", "writing/mdx", "writing/code"]],
    // Two slips in a long word.
    ["/docs/architecure", ["architecture"]],
    // The start of a short word, and a slip in one.
    ["/docs/cod", ["writing/code"]],
    ["/docs/mdz", ["writing/mdx"]],
    // Words of one or two letters match only exactly.
    ["/docs/co", []],
    // A broken percent escape is read as it is.
    ["/docs/%E9%8/docker", ["deployment/docker"]],
    ["/docs/code", ["writing/code"]],
    ["/docs/", []],
    ["/docs/zzzzzz", []],
  ])("for %s are %j", (pathname, expected) => {
    expect(slugs(pathname)).toEqual(expected);
  });

  it("are at most as many as asked for", () => {
    expect(slugs("/deployment", { limit: 1 })).toEqual(["deployment/docker"]);
    expect(slugs("/deployment", { limit: 0 })).toEqual([]);
  });

  it("are found by the label in the language being read", () => {
    const labelOf = (p: SitePage) => (p.slug === "deployment/docker" ? "容器部署" : p.label);
    expect(slugs("/zh/docs/容器部署", { labelOf })).toEqual(["deployment/docker"]);
  });

  it.each([
    ["/zh/docs/部署", ["introduction", "deployment/docker", "deployment/cloudflare"]],
    ["/zh/docs/%E9%83%A8%E7%BD%B2", ["introduction", "deployment/docker", "deployment/cloudflare"]],
    ["/zh/docs/部署到", ["deployment/cloudflare"]],
    ["/zh/docs/容器", ["deployment/docker"]],
    // One character of Chinese is too little to be part of a word.
    ["/zh/docs/部", []],
  ])(
    "in Chinese, for %s are %j: a part of a label written without spaces counts",
    (path, expected) => {
      const chinese: Record<string, string> = {
        introduction: "部署指南",
        "deployment/cloudflare": "部署到 Cloudflare",
        "deployment/docker": "容器部署",
      };
      expect(slugs(path, { labelOf: (p) => chinese[p.slug] ?? p.label })).toEqual(expected);
    },
  );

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
    expect(suggestPages(PAGES, `/${"a".repeat(600)}/docker`)).toEqual([]);
    expect(suggestPages(PAGES, `/${"a".repeat(500)}/docker`)).toEqual([PAGES[2]]);
  });

  it("reads at most twenty words of an address", () => {
    const words = Array.from({ length: 20 }, (_, index) => `w${index}`).join("/");
    expect(suggestPages(PAGES, `/${words}/docker`)).toEqual([]);
    expect(suggestPages(PAGES, `/${words.slice(4)}/docker`)).toEqual([PAGES[2]]);
  });

  it("answers a hostile address quickly", () => {
    const hostile = [
      "/".concat("%".repeat(5000)),
      "/".concat("%E9".repeat(5000)),
      "/".concat("abcdefg/".repeat(2000)),
      "/".concat("x".repeat(100_000)),
    ];
    const started = performance.now();
    for (const path of hostile) suggestPages(PAGES, path);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
