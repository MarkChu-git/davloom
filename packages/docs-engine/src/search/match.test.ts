/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  Closeness,
  editDistance,
  MAX_QUERY_LENGTH,
  MAX_QUERY_TERMS,
  markedParts,
  meet,
  queryTerms,
  stemOf,
  typosAllowed,
  wordsOf,
} from "./match";

/** The distance of the textbook table, with no early stop, to hold the fast one against. */
const reference = (a: string, b: string): number => {
  const table = Array.from({ length: a.length + 1 }, (_row, i) =>
    Array.from({ length: b.length + 1 }, (_cell, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const row = table[i] ?? [];
      const up = table[i - 1] ?? [];
      row[j] = Math.min(
        (up[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        (up[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j] ?? 0, (table[i - 2]?.[j - 2] ?? 0) + 1);
      }
    }
  }
  return table[a.length]?.[b.length] ?? 0;
};

const met = (query: string, text: string) => {
  const [term] = queryTerms(query);
  if (term === undefined) throw new Error("no term");
  return meet(term, text.toLowerCase(), () => wordsOf(text));
};

describe("editDistance", () => {
  it.each([
    ["install", "install", 0],
    ["instal", "install", 1],
    ["isntall", "install", 1],
    ["instlal", "install", 1],
    ["docekr", "docker", 1],
    ["configuraiton", "configuration", 1],
    ["kitten", "sitting", 3],
    ["", "abc", 3],
  ])("from %j to %j is %i", (a, b, distance) => {
    expect(editDistance(a, b, 5)).toBe(distance);
    expect(editDistance(b, a, 5)).toBe(distance);
  });

  it("is the textbook distance, or one past the limit once it is beyond it", () => {
    fc.assert(
      fc.property(
        fc.string({ unit: fc.constantFrom("a", "b", "c"), maxLength: 9 }),
        fc.string({ unit: fc.constantFrom("a", "b", "c"), maxLength: 9 }),
        fc.integer({ min: 0, max: 3 }),
        (a, b, limit) => {
          expect(editDistance(a, b, limit)).toBe(Math.min(reference(a, b), limit + 1));
        },
      ),
    );
  });
});

describe("stemOf", () => {
  it.each([
    ["recordings", "recording"],
    ["configuring", "configur"],
    ["deleted", "delet"],
    ["libraries", "library"],
    ["patches", "patch"],
    ["boxes", "boxes"],
    ["indexes", "index"],
    ["keys", "keys"],
    ["mounts", "mount"],
    ["status", "status"],
    ["address", "address"],
    ["analysis", "analysis"],
    ["proxy", "proxy"],
    ["反向代理", "反向代理"],
    ["Docker", "Docker"],
  ])("takes %j to %j", (word, stem) => {
    expect(stemOf(word)).toBe(stem);
  });

  it("only ever cuts an ending off, and leaves four letters at least", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z]{1,14}$/), (word) => {
        const stem = stemOf(word);
        if (stem === word) return;
        expect(stem.length).toBeGreaterThanOrEqual(4);
        // `ies` becomes `y`; every other rule keeps the start of the word as it was.
        expect(word.startsWith(stem) || word.startsWith(stem.slice(0, -1))).toBe(true);
      }),
    );
  });
});

describe("typosAllowed", () => {
  it.each([
    ["dav", 0],
    ["dock", 0],
    ["they", 0],
    ["node", 0],
    ["setup", 1],
    ["docker", 1],
    ["configur", 2],
    ["s3", 0],
    ["v1.2.3", 0],
    ["/api/keys", 0],
    ["反向代理服务器", 0],
  ])("lets %j hold %i", (word, typos) => {
    expect(typosAllowed(word)).toBe(typos);
  });
});

describe("queryTerms", () => {
  it("splits at spaces, in lower case", () => {
    expect(queryTerms("  Reverse   PROXY ")).toEqual([
      { text: "reverse", parts: ["reverse"] },
      { text: "proxy", parts: ["proxy"] },
    ]);
    expect(queryTerms("   ")).toEqual([]);
  });

  it("splits a run of Chinese into the words Intl.Segmenter finds, which join back to the run", () => {
    const [term] = queryTerms("反向代理");
    expect(term?.text).toBe("反向代理");
    expect(term?.parts.join("")).toBe("反向代理");
    expect(term?.parts.length).toBeGreaterThan(1);
  });
});

describe("meet", () => {
  it.each([
    // query, text, closeness, marks
    ["proxy", "Behind a reverse proxy", Closeness.Exact, ["proxy"]],
    ["conf", "Configuration", Closeness.Exact, ["conf"]],
    ["recordings", "The recording starts", Closeness.Form, ["recording"]],
    ["configuring", "Configure the server", Closeness.Form, ["configure"]],
    ["docekr", "Run it with Docker", Closeness.Typo, ["docker"]],
    ["confgi", "Configuration", Closeness.Typo, ["configuration"]],
    ["代理反向", "放在反向代理之后", Closeness.Form, ["代理", "反向"]],
  ] as const)("meets %j in %j", (query, text, closeness, marks) => {
    expect(met(query, text)).toEqual({ closeness, marks });
  });

  it.each([
    ["zzzzqqqq", "install the server"],
    ["dav", "day"],
    ["docker", "dock"],
    ["s4", "s3"],
    ["without", "反向代理"],
    // Four letters hold no typo, and a typo never leads to a word of three letters.
    ["they", "the cat"],
    ["node", "a note"],
    ["sync", "since"],
    ["theme", "the"],
  ])("does not meet %j in %j", (query, text) => {
    expect(met(query, text)).toBeUndefined();
  });

  it("meets every word of a text as typed, and as typed with one letter swapped", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z]{5,12}$/), fc.nat(), (word, at) => {
        const text = `before ${word} after`;
        expect(met(word, text)?.closeness).toBe(Closeness.Exact);
        const i = at % (word.length - 1);
        const swapped = word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
        expect(met(swapped, text)).toBeDefined();
      }),
    );
  });
});

describe("marking", () => {
  it.each([
    ["Behind a reverse proxy", ["proxy"], ["Behind a reverse ", "[proxy]"]],
    ["Docker and docker", ["docker"], ["[Docker]", " and ", "[docker]"]],
    ["Configuration", ["conf", "configuration"], ["[Configuration]"]],
    ["放在反向代理之后", ["反向", "代理"], ["放在", "[反向代理]", "之后"]],
    ["(a+b)", ["a+b"], ["(", "[a+b]", ")"]],
    ["nothing here", undefined, ["nothing here"]],
    ["İstanbul", ["i̇stanbul"], ["[İstanbul]"]],
    ["İstanbul", ["istanbul"], ["[İstanbul]"]],
    ["cafe\u0301 bar", ["cafe"], ["[cafe\u0301]", " bar"]],
    ["caf\u00e9 bar", ["cafe\u0301"], ["[caf\u00e9]", " bar"]],
    ["a.b and ab", ["a.b"], ["[a.b]", " and ab"]],
    ["", ["x"], []],
  ] as const)("cuts %j at %j", (text, marks, parts) => {
    expect(
      markedParts(text, marks).map((part) => (part.isMarked ? `[${part.text}]` : part.text)),
    ).toEqual(parts);
  });

  const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const graphemeStarts = (text: string) =>
    new Set([
      ...[...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map(
        (segment) => segment.index,
      ),
      text.length,
    ]);
  const unit = fc.constantFrom("a", "b", "e", "İ", "i", "\u0301", "\u0307", "é", "😀", " ", ".");

  it("gives back the text it was given, marks whole graphemes, and only what matches a mark", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string(), fc.string({ unit, maxLength: 12 })),
        fc.array(fc.oneof(fc.string({ maxLength: 4 }), fc.string({ unit, maxLength: 3 })), {
          maxLength: 4,
        }),
        (text, marks) => {
          const parts = markedParts(text, marks);
          expect(parts.map((part) => part.text).join("")).toBe(text);
          const bounds = graphemeStarts(text);
          const keys = marks.map(fold).filter((key) => key !== "");
          let at = 0;
          for (const part of parts) {
            if (part.isMarked) {
              expect(bounds.has(at)).toBe(true);
              expect(bounds.has(at + part.text.length)).toBe(true);
              expect(keys.some((key) => fold(part.text).includes(key))).toBe(true);
            }
            at += part.text.length;
          }
        },
      ),
    );
  });
});

describe("queryTerms, for a pasted wall of text", () => {
  it("reads each word once", () => {
    expect(queryTerms("they ".repeat(5000))).toEqual([{ text: "they", parts: ["they"] }]);
  });

  it(`reads at most ${MAX_QUERY_TERMS} words and the first ${MAX_QUERY_LENGTH} characters`, () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z]{1,9}$/), { maxLength: 400 }), (words) => {
        const query = words.join(" ");
        const terms = queryTerms(query);
        expect(terms.length).toBeLessThanOrEqual(MAX_QUERY_TERMS);
        expect(new Set(terms.map((term) => term.text)).size).toBe(terms.length);
        for (const term of terms) expect(query.slice(0, MAX_QUERY_LENGTH)).toContain(term.text);
      }),
    );
    expect(queryTerms(`${"x".repeat(MAX_QUERY_LENGTH)} beyond`)).toHaveLength(1);
  });
});
