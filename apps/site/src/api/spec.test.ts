import { openApiDocument } from "@davloom/schema";
import { describe, expect, it } from "vitest";
import openApi from "./openapi.json";
import { curlOf } from "./requests";
import {
  MAP_KEY,
  OPERATIONS,
  OPERATION_GROUPS,
  REFERENCE_PATHS,
  groupOfPath,
  operationBySlug,
  operationNeighbours,
  referencePath,
  successOf,
  type Field,
  type Operation,
} from "./spec";

const operation = (id: string): Operation => {
  const found = OPERATIONS.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};

const walk = (list: readonly Field[]): Field[] =>
  list.flatMap((field) => [field, ...walk(field.children)]);

describe("the OpenAPI document the site holds", () => {
  it("is the one the schemas generate; run `bun run --filter @davloom/site build:api` if not", () => {
    expect(openApi).toEqual(JSON.parse(JSON.stringify(openApiDocument("dev"))));
  });
});

describe("the operations", () => {
  it("hold every operation of the document once, each with an address of its own", () => {
    const count = Object.values(openApi.paths).reduce(
      (all, item) => all + Object.keys(item).length,
      0,
    );
    expect(OPERATIONS).toHaveLength(count);
    expect(new Set(OPERATIONS.map((candidate) => candidate.slug)).size).toBe(count);
    expect(REFERENCE_PATHS).toEqual([
      "/reference",
      ...OPERATIONS.map((candidate) => referencePath(candidate)),
      "/zh/reference",
      ...OPERATIONS.map((candidate) => referencePath(candidate, "zh-CN")),
    ]);
  });

  it.each(OPERATIONS.map((candidate) => [candidate.id, candidate] as const))(
    "%s is described in full",
    (_, candidate) => {
      expect(candidate.path.startsWith("/api/")).toBe(true);
      expect(candidate.summary.length).toBeGreaterThan(5);
      expect(candidate.title.length).toBeGreaterThan(3);
      expect(candidate.group).not.toBe("Other");
      expect(candidate.responses.length).toBeGreaterThan(0);
      expect(successOf(candidate)).toBeDefined();
      for (const field of [
        ...candidate.pathParameters,
        ...candidate.queryParameters,
        ...walk(candidate.body?.fields ?? []),
        ...candidate.responses.flatMap((response) => walk(response.fields)),
      ]) {
        expect(field.name).not.toBe("");
        expect(field.type).not.toBe("");
      }
      expect(candidate.pathParameters.map((parameter) => parameter.name)).toEqual(
        [...candidate.path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]),
      );
      const curl = curlOf(candidate);
      expect(curl.startsWith("curl ")).toBe(true);
      expect(curl).toContain(`"$DAVLOOM_URL${candidate.path.replace(/\{([^}]+)\}/g, "<$1>")}`);
    },
  );

  it("name each short title once", () => {
    const titles = OPERATIONS.map((candidate) => candidate.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("are grouped in the order of the sidebar, each operation in one group", () => {
    expect(OPERATION_GROUPS.map((group) => group.title)).toEqual([
      "Account",
      "API Keys",
      "Storage",
      "Instance",
    ]);
    expect(OPERATION_GROUPS.flatMap((group) => group.operations)).toHaveLength(OPERATIONS.length);
  });

  it("find an operation by the address, with or without slashes", () => {
    expect(operationBySlug("post-keys")?.id).toBe("postKeys");
    expect(operationBySlug("/post-keys/")?.id).toBe("postKeys");
    expect(operationBySlug("nope")).toBeUndefined();
  });

  it("know the operation before and after one", () => {
    const ordered = OPERATION_GROUPS.flatMap((group) => group.operations);
    const first = ordered[0]!;
    const last = ordered.at(-1)!;
    expect(operationNeighbours(first).previous).toBeUndefined();
    expect(operationNeighbours(first).next).toBe(ordered[1]);
    expect(operationNeighbours(last).next).toBeUndefined();
    expect(operationNeighbours(last).previous).toBe(ordered.at(-2));
  });
});

describe("groupOfPath", () => {
  it.each([
    ["/api/keys/{id}", "API Keys"],
    ["/api/mounts", "Storage"],
    ["/api/me", "Account"],
    ["/api/audit", "Instance"],
    ["/api/openapi.json", "Instance"],
    ["/api/else", "Other"],
    ["/", "Other"],
  ])("puts %s under %s", (path, group) => {
    expect(groupOfPath(path)).toBe(group);
  });
});

describe("the fields of the API", () => {
  it("read an array answer as its items' fields", () => {
    const answer = operation("getBackends").responses[0];
    expect(answer?.type).toBe("Backend[]");
    expect(answer?.fields.map((field) => field.name)).toContain("name");
  });

  it("merge the objects of a union, and the values of a property they share", () => {
    const state = walk(operation("getBackends").responses[0]?.fields ?? []).find(
      (field) => field.name === "state",
    );
    expect(state?.values).toEqual(["answered", "failed", "not-opened"]);
  });

  it.each([
    ["postRegistrationImport", "number"],
    ["getBackends", "string | boolean"],
  ])("show the maps: %s's values are %s", (id, type) => {
    const map = walk(operation(id).responses[0]?.fields ?? []).find(
      (field) => field.name === MAP_KEY,
    );
    expect(map?.type).toBe(type);
  });
});

describe("curlOf", () => {
  it("sends the session cookie and, for a write, the origin and the JSON body", () => {
    expect(curlOf(operation("postKeys"))).toBe(
      `curl -X POST "$DAVLOOM_URL/api/keys" \\
  -b jar.txt \\
  -H "origin: $DAVLOOM_URL" \\
  -H 'content-type: application/json' \\
  -d '${JSON.stringify(operation("postKeys").body?.example, null, 2)}'`,
    );
  });

  it("sends neither cookie nor origin for a public read, and writes path parameters as placeholders", () => {
    expect(curlOf(operation("getHealth"))).toBe(`curl "$DAVLOOM_URL/api/health"`);
    expect(curlOf(operation("deleteKeysId"))).toContain(`"$DAVLOOM_URL/api/keys/<id>"`);
  });

  it("puts a required query parameter in the address", () => {
    const query = {
      ...operation("getAudit"),
      queryParameters: [{ ...operation("getAudit").queryParameters[0]!, required: true }],
    };
    expect(curlOf(query)).toContain("/api/audit?before=<before>");
  });
});
