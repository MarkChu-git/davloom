import { openApiDocument } from "@davloom/schema";
import { describe, expect, it } from "vitest";
import openApi from "./openapi.json";
import { curlOf } from "./requests";
import {
  MAP_KEY,
  OPERATIONS,
  OPERATION_GROUPS,
  REFERENCE_PATHS,
  exampleOf,
  fields,
  groupOfPath,
  operationBySlug,
  operationNeighbours,
  operationsOf,
  referencePath,
  slugOf,
  successOf,
  typeOf,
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

  it("read a document with nothing in it", () => {
    expect(operationsOf({})).toEqual([]);
    expect(operationsOf(null)).toEqual([]);
    const [bare] = operationsOf({ paths: { "/api/x": { get: {} } } });
    expect(bare).toMatchObject({ id: "get/api/x", summary: "get/api/x", group: "Other" });
    expect(bare?.responses).toEqual([]);
    expect(bare?.isPublic).toBe(false);
  });
});

describe("slugOf and groupOfPath", () => {
  it.each([
    ["postKeys", "post-keys"],
    ["patchBackendsIdVerify", "patch-backends-id-verify"],
    ["getOpenapiJson", "get-openapi-json"],
  ])("writes %s as %s", (id, slug) => {
    expect(slugOf(id)).toBe(slug);
  });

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

describe("typeOf", () => {
  it.each([
    [{ type: "string" }, "string"],
    [{ type: "string", format: "date-time" }, "string<date-time>"],
    [{ type: "array", items: { type: "number" } }, "number[]"],
    [{ anyOf: [{ type: "string" }, { type: "null" }] }, "string | null"],
    [{ anyOf: [{ type: "string" }, { type: "string" }] }, "string"],
    [{ $ref: "#/components/schemas/ApiKey" }, "ApiKey"],
    [{ type: "array", items: { $ref: "#/components/schemas/ApiKey" } }, "ApiKey[]"],
    [{}, "any"],
  ])("writes %j as %s", (schema, type) => {
    expect(typeOf(schema)).toBe(type);
  });
});

describe("fields", () => {
  it("lists an object's properties, its required ones marked", () => {
    const list = fields({
      type: "object",
      properties: { a: { type: "string", description: "Say a." }, b: { type: "number" } },
      required: ["a"],
    });
    expect(list.map((field) => [field.name, field.type, field.required])).toEqual([
      ["a", "string", true],
      ["b", "number", false],
    ]);
    expect(list[0]?.description).toBe("Say a.");
  });

  it("lists the values of an enum and the children of a reference", () => {
    const [access, nested] = fields({
      type: "object",
      properties: {
        access: { type: "string", enum: ["read-only", "read-write"] },
        key: { $ref: "#/components/schemas/ApiKey" },
      },
    });
    expect(access?.values).toEqual(["read-only", "read-write"]);
    expect(nested?.children.map((child) => child.name)).toContain("name");
  });

  it("lists the properties of the items of an array", () => {
    const events = fields(recordFor("AuditPage")).find((field) => field.name === "events");
    expect(events?.type).toBe("AuditEvent[]");
    expect(events?.children.map((child) => child.name)).toContain("action");
  });

  it("reads an array answer as its items' fields", () => {
    const answer = operation("getBackends").responses[0];
    expect(answer?.type).toBe("Backend[]");
    expect(answer?.fields.map((field) => field.name)).toContain("name");
  });

  it("merges the objects of a union, and the values of a property they share", () => {
    const state = walk(operation("getBackends").responses[0]?.fields ?? []).find(
      (field) => field.name === "state",
    );
    expect(state?.values).toEqual(["answered", "failed", "not-opened"]);
  });

  it("merges a union of objects, a property only some members have being optional", () => {
    const list = fields({
      anyOf: [
        {
          type: "object",
          properties: { a: { type: "string" }, b: { type: "string" } },
          required: ["a", "b"],
        },
        {
          type: "object",
          properties: { a: { type: "string" }, c: { type: "string" } },
          required: ["a"],
        },
      ],
    });
    expect(list.map((field) => [field.name, field.required])).toEqual([
      ["a", true],
      ["b", false],
      ["c", false],
    ]);
  });

  it.each([
    [{ type: "number" }, "number", []],
    [{ anyOf: [{ type: "string" }, { type: "boolean" }] }, "string | boolean", []],
    [
      { type: "object", properties: { size: { type: "number" } }, required: ["size"] },
      "object",
      ["size"],
    ],
  ])("lists the values of a map of %j under %s", (values, type, children) => {
    const list = fields({
      type: "object",
      properties: { name: { type: "string" } },
      additionalProperties: values,
    });
    expect(list.map((field) => field.name)).toEqual(["name", MAP_KEY]);
    const map = list[1];
    expect([map?.type, map?.required, map?.children.map((child) => child.name)]).toEqual([
      type,
      false,
      children,
    ]);
  });

  it.each([[true], [false], [undefined]])(
    "lists nothing more for additionalProperties %j, which names no values",
    (more) => {
      expect(fields({ type: "object", properties: { a: {} }, additionalProperties: more })).toEqual(
        fields({ type: "object", properties: { a: {} } }),
      );
    },
  );

  it.each([
    ["postRegistrationImport", "number"],
    ["getBackends", "string | boolean"],
  ])("shows the maps of the API: %s's values are %s", (id, type) => {
    const map = walk(operation(id).responses[0]?.fields ?? []).find(
      (field) => field.name === MAP_KEY,
    );
    expect(map?.type).toBe(type);
  });

  it("stops descending below four levels", () => {
    const nested = (levels: number): Record<string, unknown> =>
      levels === 0 ? { type: "string" } : { type: "object", properties: { n: nested(levels - 1) } };
    const depth = (list: readonly Field[]): number =>
      list.length === 0 ? 0 : 1 + Math.max(...list.map((field) => depth(field.children)));
    expect(depth(fields(nested(8)))).toBe(4);
  });
});

const recordFor = (name: string): Record<string, unknown> => ({
  $ref: `#/components/schemas/${name}`,
});

describe("exampleOf", () => {
  it.each([
    [{ type: "string" }, "string"],
    [{ type: "string", format: "date-time" }, "2026-11-16T12:00:00Z"],
    [{ type: "number" }, 0],
    [{ type: "boolean" }, true],
    [{ type: "string", enum: ["a", "b"] }, "a"],
    [{ anyOf: [{ type: "null" }, { type: "string" }] }, "string"],
    [{ type: "array", items: { type: "string" } }, ["string"]],
    [{ type: "object", properties: { a: { type: "number" } } }, { a: 0 }],
    [{ type: "null" }, null],
    [{}, null],
    [{ type: "string", examples: ["Laptop", "Phone"] }, "Laptop"],
    [{ type: "string", example: "Laptop" }, "Laptop"],
    [{ type: "string", examples: [] }, "string"],
  ])("makes %j into %j", (schema, example) => {
    expect(exampleOf(schema)).toEqual(example);
  });

  it("follows references and gives up on a structure deeper than four levels", () => {
    expect(exampleOf(recordFor("CreatedKey"))).toEqual({ id: "string", key: "string" });
    const deep = (n: number): Record<string, unknown> =>
      n === 0 ? { type: "string" } : { type: "object", properties: { n: deep(n - 1) } };
    expect(JSON.stringify(exampleOf(deep(8)))).toBe('{"n":{"n":{"n":{"n":{}}}}}');
    const arrays = (n: number): Record<string, unknown> =>
      n === 0 ? { type: "string" } : { type: "array", items: arrays(n - 1) };
    expect(JSON.stringify(exampleOf(arrays(8)))).toBe("[[[[[]]]]]");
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
