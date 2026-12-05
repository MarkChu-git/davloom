import { describe, expect, it } from "vitest";
import { allSources } from "./docs";
import { DOC_PAGES, docPath } from "./nav";
import { OPERATIONS, referencePath } from "../api/spec";
import { buildIndex, operationEntries, searchIndex, type SearchEntry } from "./search";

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
    ["quick", "Quickstart"],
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
    expect(entries.every((entry) => entry.kind === "operation")).toBe(true);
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
