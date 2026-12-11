import { afterEach, describe, expect, it, vi } from "vitest";

// A browser without Intl.Segmenter (Firefox before 125): words split at what is no letter or
// digit, and a grapheme is a code point with the accents after it.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

const withoutSegmenter = async () => {
  vi.resetModules();
  vi.stubGlobal("Intl", { ...Intl, Segmenter: undefined });
  return import("./match");
};

describe("matching without Intl.Segmenter", () => {
  it("splits words at what is no letter or digit, each once", async () => {
    const { wordsOf } = await withoutSegmenter();
    expect(wordsOf("Run it, run IT: v2 (fast)")).toEqual(["run", "it", "v2", "fast"]);
    expect(wordsOf("")).toEqual([]);
  });

  it("keeps a Chinese run whole, so it is met as typed", async () => {
    const { queryTerms, meet, wordsOf } = await withoutSegmenter();
    const [term] = queryTerms("反向代理");
    expect(term?.parts).toEqual(["反向代理"]);
    expect(term && meet(term, "放在反向代理之后", () => wordsOf("放在反向代理之后"))).toBeDefined();
  });

  it("marks a letter with the accents after it, and a character outside the basic plane", async () => {
    const { markedParts } = await withoutSegmenter();
    expect(markedParts("́café bar", ["cafe"])).toEqual([
      { text: "́", isMarked: false },
      { text: "café", isMarked: true },
      { text: " bar", isMarked: false },
    ]);
    expect(markedParts("😀 ok", ["ok"])).toEqual([
      { text: "😀 ", isMarked: false },
      { text: "ok", isMarked: true },
    ]);
  });
});
