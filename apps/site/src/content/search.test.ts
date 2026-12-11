import { describe, expect, it } from "vitest";
import { allSources } from "./docs";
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
