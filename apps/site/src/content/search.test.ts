import { describe, expect, it } from "vitest";
import { allSources, loadAllSources } from "./docs";
import { DOC_PAGES, docPath } from "./nav";
import { OPERATIONS, referencePath } from "../api/spec";
import {
  buildIndex,
  operationEntries,
  operationFieldText,
  searchIndex,
  sectionTexts,
  type SearchEntry,
} from "./search";

// The pages' text loads when a page shows it; these read every page's.
await loadAllSources();

const index = buildIndex(allSources());
const byLabel = (entries: readonly SearchEntry[]) => entries.map((entry) => entry.label);

describe("the search index", () => {
  it("holds every page once, and no page's own title as a heading", () => {
    const pages = index.filter((entry) => entry.kind === "page");
    expect(pages.map((entry) => entry.id)).toEqual(DOC_PAGES.map((page) => docPath(page)));
    expect(
      index.filter((entry) => entry.kind === "heading").every((entry) => entry.id.includes("#")),
    ).toBe(true);
  });

  it("gives each entry a group and an address that stays on the site", () => {
    for (const entry of index) {
      expect(entry.group.length).toBeGreaterThan(0);
      expect(entry.id.startsWith("/docs")).toBe(true);
    }
  });
});

describe("searchIndex", () => {
  it("lists the pages for an empty query", () => {
    expect(searchIndex(index, "")).toEqual(index.filter((entry) => entry.kind === "page"));
    expect(searchIndex(index, "   ")).toEqual(searchIndex(index, ""));
  });

  it.each([
    ["docker", "Docker"],
    ["DOCKER", "Docker"],
    ["quick", "Setup guide"],
    ["limits free", "Limits of the Free plan"],
    ["s3", "Docker"],
  ])("finds %j, with %j among the results", (query, label) => {
    expect(byLabel(searchIndex(index, query))).toContain(label);
  });

  it("puts a page before a heading, and a label that starts with the query first", () => {
    const results = searchIndex(index, "docker");
    expect(results[0]).toMatchObject({ kind: "page", label: "Docker" });
    const firstHeading = results.findIndex((entry) => entry.kind === "heading");
    expect(results.slice(0, firstHeading).every((entry) => entry.kind === "page")).toBe(true);
  });

  it("finds a page by what its description says", () => {
    expect(byLabel(searchIndex(index, "tagged"))).toContain("Releases and rollback");
  });

  it("returns nothing for a query that matches nothing, and never more than 30 results", () => {
    expect(searchIndex(index, "zzzzqqqq")).toEqual([]);
    expect(searchIndex(index, "a").length).toBeLessThanOrEqual(30);
  });

  it("needs every word of the query", () => {
    expect(searchIndex(index, "docker zzzzqqqq")).toEqual([]);
  });
});

describe("operationEntries", () => {
  const withApi = [...index, ...operationEntries(OPERATIONS)];

  it("holds each operation once, with an address in the API reference", () => {
    const entries = operationEntries(OPERATIONS);
    expect(entries.map((entry) => entry.id)).toEqual(
      OPERATIONS.map((operation) => referencePath(operation)),
    );
    expect(entries.every((entry) => entry.kind === "extra")).toBe(true);
  });

  it.each([
    ["audit trail", "Audit trail"],
    ["/api/keys", "Create a key"],
    ["delete", "Revoke a key"],
    ["newest first", "Audit trail"],
  ])("finds %j, with %j among the results", (query, label) => {
    expect(byLabel(searchIndex(withApi, query))).toContain(label);
  });

  it("keeps an operation out of the list shown before anything is typed", () => {
    expect(searchIndex(withApi, "").every((entry) => entry.kind === "page")).toBe(true);
  });
});

describe("sectionTexts", () => {
  it("splits at the headings and writes each section as plain words", () => {
    const sections = sectionTexts(
      "Lead [link](x) text.\n\n# Title\n\nIntro **bold** and `code`.\n\n## One\n\n- item a\n- item b\n\n```bash\nrun --fast\n## not a heading\n```\n\n### Two\n\n> [!NOTE]\n> :::x\n:::note{title=a}\n| a | b |\n",
    );
    expect(sections.map((section) => section.level)).toEqual([0, 1, 2, 3]);
    expect(sections[0]?.text).toBe("Lead link text.");
    expect(sections[1]?.text).toBe("Intro bold and code .");
    expect(sections[2]?.text).toBe("item a item b run --fast ## not a heading");
    expect(sections[3]?.text).toBe("a b");
  });
});

describe("searching the text of the pages", () => {
  it("finds a section by what its text says, with the words around the match", () => {
    const results = searchIndex(index, "reverse proxy");
    const hit = results.find((entry) => entry.detail.includes("proxy") && entry.kind === "heading");
    expect(hit).toBeDefined();
    const text = searchIndex(index, "chunk rows");
    expect(text.length).toBeGreaterThan(0);
    expect(text[0]?.detail.toLowerCase()).toContain("chunk rows");
  });

  it("ranks a match in a name before one in the text", () => {
    const results = searchIndex(index, "docker");
    const named = results.findIndex((entry) => entry.label.toLowerCase().includes("docker"));
    const textual = results.findIndex((entry) => !entry.label.toLowerCase().includes("docker"));
    expect(named).toBeLessThan(textual === -1 ? Infinity : textual);
  });

  it("takes some words from the name and some from the text", () => {
    const results = searchIndex(index, "docker chunk");
    expect(
      results.every(
        (entry) =>
          entry.text?.toLowerCase().includes("chunk") ||
          entry.label.toLowerCase().includes("chunk"),
      ),
    ).toBe(true);
  });

  it("gives a page's snippet in place of its description, and a heading's after its page", () => {
    const entries: SearchEntry[] = [
      {
        id: "/p",
        label: "Alpha",
        detail: "A page",
        group: "g",
        kind: "page",
        text: "the quick brown fox jumps over a very long fence line of text",
      },
      {
        id: "/p#h",
        label: "Beta",
        detail: "Alpha",
        group: "g",
        kind: "heading",
        text: "short fox text",
      },
    ];
    const [page, heading] = searchIndex(entries, "fox");
    expect(page?.detail).toContain("quick brown fox");
    expect(heading?.detail).toBe("Alpha: short fox text");
    expect(searchIndex(entries, "fence")[0]?.detail).toMatch(/^…?.*fence.*…?$/);
  });
});

describe("the fields of an operation", () => {
  const withApi = [...index, ...operationEntries(OPERATIONS)];
  const named = OPERATIONS.flatMap((operation) =>
    [...operation.pathParameters, ...operation.queryParameters, ...(operation.body?.fields ?? [])]
      .filter((field) => field.name.length >= 3)
      .map((field) => [operation, field.name] as const),
  );

  it("are in the text of the operation's entry", () => {
    expect(named.length).toBeGreaterThan(0);
    for (const [operation, name] of named) {
      expect(operationFieldText(operation).split(" ")).toContain(name);
    }
  });

  it("find the operation", () => {
    for (const [operation, name] of named) {
      const ids = searchIndex(withApi, name).map((entry) => entry.id);
      expect(ids, `${name} finds ${operation.id}`).toContain(referencePath(operation));
    }
  });

  it("leave out the fields of a refusal, which every operation shares", () => {
    for (const operation of OPERATIONS) {
      const refusals = operation.responses.filter((response) => !response.status.startsWith("2"));
      const successes = new Set(
        operation.responses
          .filter((response) => response.status.startsWith("2"))
          .flatMap((response) => response.fields.map((field) => field.name)),
      );
      const inputs = new Set(
        [
          ...operation.pathParameters,
          ...operation.queryParameters,
          ...(operation.body?.fields ?? []),
        ].map((field) => field.name),
      );
      const words = operationFieldText(operation).split(" ");
      for (const field of refusals.flatMap((response) => response.fields)) {
        if (successes.has(field.name) || inputs.has(field.name)) continue;
        expect(words).not.toContain(field.name);
      }
    }
  });
});

/**
 * The search before typos and other forms were added, kept as the oracle of the words as typed:
 * every word of the query a substring of the name or the text, ranked by kind, by the label's start
 * and by the name, 30 at most.
 */
const asTyped = (entries: readonly SearchEntry[], query: string): string[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const phrase = words.join(" ");
  return entries
    .flatMap((entry) => {
      const label = entry.label.toLowerCase();
      const named = entry.kind === "heading" ? label : `${label} ${entry.detail.toLowerCase()}`;
      const body = entry.text?.toLowerCase() ?? "";
      if (!words.every((word) => named.includes(word) || body.includes(word))) return [];
      const isNamed = words.every((word) => named.includes(word));
      const score =
        (entry.kind === "page" ? 0 : entry.kind === "extra" ? 1 : 2) +
        (label.startsWith(phrase) ? 0 : 1) +
        (label.includes(phrase) ? 0 : 1) +
        (isNamed ? 0 : 4);
      return [{ id: entry.id, score }];
    })
    .toSorted((a, b) => a.score - b.score)
    .slice(0, 30)
    .map(({ id }) => id);
};

describe("the words as typed come first, on the site's own index", () => {
  const cases = [
    ["en", "they", 10],
    ["en", "node", 3],
  ] as const;

  it.each(cases)("%s %j finds what it found as typed, and nothing else", (locale, query, count) => {
    const all = [
      ...buildIndex(allSources(locale), locale),
      ...operationEntries(OPERATIONS, locale),
    ];
    expect(asTyped(all, query)).toHaveLength(count);
    expect(searchIndex(all, query).map((entry) => entry.id)).toEqual(asTyped(all, query));
  });

  it.each([
    ["en", "sync"],
    ["zh-CN", "页面"],
    ["zh-CN", "上传"],
    ["zh-CN", "服务器"],
  ] as const)("%s %j finds only what holds it as typed", (locale, query) => {
    const all = [
      ...buildIndex(allSources(locale), locale),
      ...operationEntries(OPERATIONS, locale),
    ];
    expect(asTyped(all, query).length).toBeGreaterThan(0);
    expect(searchIndex(all, query).map((entry) => entry.id)).toEqual(asTyped(all, query));
  });

  for (const locale of ["en", "zh-CN"] as const) {
    const all = [
      ...buildIndex(allSources(locale), locale),
      ...operationEntries(OPERATIONS, locale),
    ];
    const text = all.map((entry) => `${entry.label} ${entry.detail} ${entry.text ?? ""}`).join(" ");
    // English: every word of four to ten letters. Chinese: every two and three characters in a row
    // of the labels, and a spread of them from the text.
    const queries =
      locale === "en"
        ? [...new Set(text.toLowerCase().match(/\b[a-z]{4,10}\b/g) ?? [])]
        : [
            ...new Set(
              [...text.matchAll(/\p{Script=Han}+/gu)].flatMap(([run]) =>
                [2, 3].flatMap((size) =>
                  Array.from({ length: Math.max(0, run.length - size + 1) }, (_, at) =>
                    run.slice(at, at + size),
                  ),
                ),
              ),
            ),
          ].filter((_, at) => at % 3 === 0);

    it(`keeps every result as typed, first and in order, for ${locale} (${queries.length} queries)`, () => {
      expect(queries.length).toBeGreaterThan(300);
      for (const query of queries) {
        const typed = asTyped(all, query);
        const found = searchIndex(all, query).map((entry) => entry.id);
        expect(found.slice(0, typed.length), query).toEqual(typed);
        // What follows the words as typed is only what they do not find.
        if (typed.length === 30) expect(found).toHaveLength(30);
      }
      // More than a thousand searches take longer than the usual limit on a busy machine.
    }, 30_000);
  }

  it("never lists more than 30, and adds a typo's results only after the words as typed", () => {
    const all = [...buildIndex(allSources()), ...operationEntries(OPERATIONS)];
    expect(asTyped(all, "dcoker")).toEqual([]);
    const found = searchIndex(all, "dcoker");
    expect(found.length).toBeGreaterThan(0);
    expect(found.length).toBeLessThanOrEqual(30);
    expect(found[0]?.label).toBe("Docker");
  });
});

describe("a typo in a page's title, on the site's own index", () => {
  it.each(["en", "zh-CN"] as const)(
    "finds each page by a word of its title with two letters swapped, in %s",
    (locale) => {
      const all = [
        ...buildIndex(allSources(locale), locale),
        ...operationEntries(OPERATIONS, locale),
      ];
      const pages = all.filter((entry) => entry.kind === "page");
      let checked = 0;
      for (const target of pages) {
        const word = target.label.split(/\s+/).find((candidate) => /^[a-z]{5,}$/i.test(candidate));
        if (word === undefined) continue;
        const typo = `${word[0]}${word[2]}${word[1]}${word.slice(3)}`;
        expect(
          searchIndex(all, typo).map((hit) => hit.id),
          `${typo} finds ${target.id}`,
        ).toContain(target.id);
        checked++;
      }
      if (locale === "en") expect(checked).toBeGreaterThan(2);
    },
  );
});
