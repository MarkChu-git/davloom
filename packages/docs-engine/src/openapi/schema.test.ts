import { describe, expect, it } from "vitest";
import { PETSTORE } from "./petstore.testing";
import { MAP_KEY, createSchemaReader, type Field } from "./schema";

const reader = createSchemaReader(PETSTORE);
const named = (name: string) => ({ $ref: `#/components/schemas/${name}` });

describe("typeOf", () => {
  it.each([
    [{ type: "string" }, "string"],
    [{ type: "string", format: "date-time" }, "string<date-time>"],
    [{ type: "array", items: { type: "number" } }, "number[]"],
    [{ anyOf: [{ type: "string" }, { type: "null" }] }, "string | null"],
    [{ anyOf: [{ type: "string" }, { type: "string" }] }, "string"],
    [{ $ref: "#/components/schemas/Animal" }, "Animal"],
    [{ type: "array", items: { $ref: "#/components/schemas/Animal" } }, "Animal[]"],
    [{}, "any"],
    [{ properties: { a: {} } }, "object"],
    [{ type: ["string", "null"] }, "string | null"],
    [{ type: ["integer"] }, "integer"],
    [{ type: "string", nullable: true }, "string | null"],
    [{ ...named("Pet"), nullable: true }, "Pet | null"],
    [{ oneOf: [named("Pet"), named("Order")] }, "Pet | Order"],
    [{ allOf: [named("Pet"), named("Order")] }, "Pet & Order"],
    [{ type: "array", items: { type: ["string", "number"] } }, "(string | number)[]"],
    [{ type: "array", items: { allOf: [named("Pet"), named("Order")] } }, "(Pet & Order)[]"],
    [{ const: 3 }, "number"],
    [{ const: null }, "null"],
    [{ const: [1] }, "array[]".replace("array", "any")],
    [{ $ref: "#/components/schemas/A~1b%20c" }, "A/b c"],
    [{ $ref: "#/components/schemas/50%" }, "50%"],
  ])("writes %j as %s", (schema, type) => {
    expect(reader.typeOf(schema)).toBe(type);
  });
});

describe("resolve", () => {
  it("follows a reference to a reference, and what is written beside one goes over it", () => {
    const { resolve } = createSchemaReader({
      defs: [{ $ref: "#/other~1place/x" }],
      "other/place": { x: { type: "string", description: "There." } },
    });
    expect(resolve({ $ref: "#/defs/0", description: "Here." })).toEqual({
      type: "string",
      description: "Here.",
    });
  });

  it.each([
    ["#/components/schemas/Nothing"],
    ["#/components/schemas/toString"],
    ["#/openapi/x"],
    ["other.yaml#/Pet"],
  ])("finds nothing at %s", (ref) => {
    expect(reader.resolve({ $ref: ref })).toEqual({});
  });

  it("gives up on references that go round", () => {
    const round = createSchemaReader({ a: { $ref: "#/b" }, b: { $ref: "#/a" } });
    expect(round.resolve({ $ref: "#/a" })).toEqual({});
  });
});

const names = (list: readonly Field[]) => list.map((field) => field.name);

describe("fields", () => {
  it("lists an object's properties, its required ones marked", () => {
    const list = reader.fields({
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
    const [access, nested] = reader.fields({
      type: "object",
      properties: {
        access: { type: "string", enum: ["read-only", "read-write"] },
        key: { $ref: "#/components/schemas/Animal" },
      },
    });
    expect(access?.values).toEqual(["read-only", "read-write"]);
    expect(nested?.children.map((child) => child.name)).toContain("name");
  });

  it("merges a union of objects, a property only some members have being optional", () => {
    const list = reader.fields({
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
    const list = reader.fields({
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
      expect(
        reader.fields({ type: "object", properties: { a: {} }, additionalProperties: more }),
      ).toEqual(reader.fields({ type: "object", properties: { a: {} } }));
    },
  );

  it("lists the properties of the items of an array, nullable or not", () => {
    const list = reader.fields({
      type: "object",
      properties: { pets: { type: ["array", "null"], items: named("Animal") } },
    });
    expect(list[0]?.type).toBe("Animal[] | null");
    expect(list[0]?.children.map((child) => child.name)).toEqual(["name", "born"]);
    expect(
      reader.fields({ type: "array", items: named("Order") }).map((field) => field.name),
    ).toEqual(["pet", "note"]);
  });

  it("merges allOf, and names a schema within itself without listing it again", () => {
    const list = reader.fields(named("Pet"));
    expect(list.map((field) => [field.name, field.type, field.required])).toEqual([
      ["name", "string", true],
      ["born", "string<date> | null", false],
      ["id", "integer", true],
      ["pin", "string", false],
      ["kind", "string", false],
      ["weight", "number | null", false],
      ["parent", "Pet", false],
    ]);
    expect(list.at(-1)?.children).toEqual([]);
    expect(list.find((field) => field.name === "kind")?.values).toEqual(["cat", "dog"]);
  });

  it("ends on an allOf that holds itself", () => {
    const round = createSchemaReader({
      a: { type: "object", allOf: [{ $ref: "#/a" }], properties: { x: { type: "string" } } },
    });
    expect(round.fields({ $ref: "#/a" }).map((field) => field.name)).toEqual(["x"]);
    expect(round.exampleOf({ $ref: "#/a" })).toEqual({ x: "string" });
  });

  it("keeps the properties an object has beside a union", () => {
    const list = reader.fields({
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
      oneOf: [
        { properties: { a: { type: "string" } }, required: ["a"] },
        { properties: { b: { type: "string" } } },
      ],
    });
    expect(list.map((field) => [field.name, field.required])).toEqual([
      ["id", true],
      ["a", false],
      ["b", false],
    ]);
  });

  it.each([
    [{ type: ["object", "null"], properties: { a: { type: "string" } }, required: ["a"] }],
    [{ type: "object", nullable: true, properties: { a: { type: "string" } }, required: ["a"] }],
    [{ nullable: true, allOf: [{ properties: { a: { type: "string" } }, required: ["a"] }] }],
    [{ nullable: true, oneOf: [{ properties: { a: { type: "string" } }, required: ["a"] }] }],
  ])("lists what an object that may be null holds: %j", (schema) => {
    const [field] = reader.fields({ type: "object", properties: { x: schema } });
    expect(field?.type).toBe("object | null");
    expect(field?.children.map(({ name, required }) => [name, required])).toEqual([["a", true]]);
    expect(reader.exampleOf(schema)).toEqual({ a: "string" });
  });

  it("gives the values of an enum only when every member of a union has some", () => {
    const [mixed, all] = reader.fields({
      type: "object",
      properties: {
        mixed: { anyOf: [{ enum: ["a"] }, { type: "string" }] },
        all: { anyOf: [{ enum: ["a", "b"] }, { enum: ["b", "c"] }, { type: "null" }] },
      },
    });
    expect(mixed?.values).toEqual([]);
    expect(all?.values).toEqual(["a", "b", "c"]);
  });

  it.each([
    ["readOnly", "id"],
    ["writeOnly", "pin"],
  ] as const)("leaves out what is %s", (omit, name) => {
    expect(names(reader.fields(named("Pet")))).toContain(name);
    expect(names(reader.fields(named("Pet"), omit))).not.toContain(name);
    expect(reader.exampleOf(named("Pet"), omit)).not.toHaveProperty(name);
  });

  it("stops descending below four levels", () => {
    const nested = (levels: number): Record<string, unknown> =>
      levels === 0 ? { type: "string" } : { type: "object", properties: { n: nested(levels - 1) } };
    const depth = (list: readonly Field[]): number =>
      list.length === 0 ? 0 : 1 + Math.max(...list.map((field) => depth(field.children)));
    expect(depth(reader.fields(nested(8)))).toBe(4);
  });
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
    [{ type: "string", default: "Tablet" }, "Tablet"],
    [{ type: "string", format: "email" }, "name@example.com"],
    [{ type: "string", format: "unheard-of" }, "string"],
    [{ type: "integer", minimum: 3 }, 3],
    [{ type: "integer", minimum: -3 }, 0],
    [{ const: "cat" }, "cat"],
    [{ type: ["string", "null"], enum: [null, "a"] }, "a"],
    [
      {
        type: "object",
        properties: { id: { type: "number" } },
        oneOf: [{ properties: { a: { type: "string" } } }, { properties: { b: {} } }],
      },
      { id: 0, a: "string" },
    ],
  ])("makes %j into %j", (schema, example) => {
    expect(reader.exampleOf(schema)).toEqual(example);
  });

  it("follows references, and leaves a thing within itself out", () => {
    expect(reader.exampleOf(named("Pet"))).toEqual({
      name: "Rex",
      born: "2026-11-16",
      id: 1,
      pin: "string",
      kind: "cat",
      weight: 0,
    });
    const tree = createSchemaReader({
      node: {
        type: "object",
        required: ["left", "all"],
        properties: {
          left: { $ref: "#/node" },
          all: { type: "array", items: { $ref: "#/node" } },
          right: { $ref: "#/node" },
        },
      },
      either: { anyOf: [{ $ref: "#/either" }] },
      list: { anyOf: [{ type: "array", items: { $ref: "#/list" } }, { type: "string" }] },
    });
    expect(tree.exampleOf({ $ref: "#/node" })).toEqual({ left: {}, all: [] });
    expect(tree.exampleOf({ $ref: "#/either" })).toBeNull();
    expect(tree.exampleOf({ $ref: "#/list" })).toBe("string");
  });

  it("gives up on a structure deeper than four levels", () => {
    const deep = (n: number): Record<string, unknown> =>
      n === 0 ? { type: "string" } : { type: "object", properties: { n: deep(n - 1) } };
    expect(JSON.stringify(reader.exampleOf(deep(8)))).toBe('{"n":{"n":{"n":{"n":{}}}}}');
    const arrays = (n: number): Record<string, unknown> =>
      n === 0 ? { type: "string" } : { type: "array", items: arrays(n - 1) };
    expect(JSON.stringify(reader.exampleOf(arrays(8)))).toBe("[[[[[]]]]]");
  });
});
