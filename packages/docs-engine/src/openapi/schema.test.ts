import { describe, expect, it } from "vitest";
import { PETSTORE } from "./petstore.testing";
import { MAP_KEY, createSchemaReader, type Field, type Schema } from "./schema";

const reader = createSchemaReader(PETSTORE);
const named = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const withIds = (...ids: object[]) => ({
  oneOf: ids.map((id) => ({ type: "object", properties: { id, name: { type: "string" } } })),
});

const mapOf = (type: string) => ({ type: "object", additionalProperties: { type } });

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

const reads = (schemas: object) => {
  const own = createSchemaReader({ components: { schemas } });
  return {
    ...own,
    rows: (schema: Schema) =>
      own.fields(schema).map(({ name, type, required }) => [name, type, required]),
  };
};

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

  const text = { type: "string" };
  const A = { type: "object", required: ["a"], properties: { a: text } };
  const B = { type: "object", required: ["b"], properties: { b: text } };
  const C = { type: "object", required: ["c"], properties: { c: text } };

  it.each([
    ["3.1", { ...A, type: ["object", "null"] }],
    ["3.0", { ...A, nullable: true }],
  ])("keeps what a base that may be null holds, as %s writes it", (_version, Base) => {
    const { rows, exampleOf } = reads({ Base });
    const schema = { allOf: [named("Base"), { properties: { b: text } }] };
    expect(rows(schema)).toEqual([
      ["a", "string", true],
      ["b", "string", false],
    ]);
    expect(exampleOf(schema)).toEqual({ a: "string", b: "string" });
  });

  it("keeps what the one member of a union holds beside an object's own", () => {
    const { rows } = reads({ A });
    expect(rows({ type: "object", properties: { kind: text }, oneOf: [named("A")] })).toEqual([
      ["a", "string", true],
      ["kind", "string", false],
    ]);
  });

  it("holds every union of an allOf", () => {
    const { rows, exampleOf } = reads({ A, B, C });
    const schema = {
      allOf: [{ oneOf: [named("A"), named("B")] }, { oneOf: [named("C"), named("B")] }],
    };
    expect(rows(schema).map(([name]) => name)).toEqual(["a", "c", "b"]);
    expect(exampleOf(schema)).toEqual({ a: "string", c: "string" });
    // More members than a page could show are listed, and not each with each.
    const many = { oneOf: Array.from({ length: 8 }, () => named("A")) };
    expect(rows({ allOf: [many, many] })).toEqual([["a", "string", true]]);
  });

  it("adds to a property what a later part says of it", () => {
    const { rows, exampleOf, fields } = reads({ A });
    const later = (a: object) => ({ allOf: [named("A"), { properties: { a } }] });
    const said = later({ description: "Better text." });
    expect(rows(said)).toEqual([["a", "string", true]]);
    expect(fields(said)[0]?.description).toBe("Better text.");
    expect(exampleOf(said)).toEqual({ a: "string" });
    expect(fields(later({ enum: ["x"] }))[0]).toMatchObject({ type: "string", values: ["x"] });
    const nested = {
      allOf: [
        { properties: { p: named("A") } },
        { properties: { p: { properties: { b: text } } } },
      ],
    };
    expect(fields(nested)[0]?.children.map(({ name }) => name)).toEqual(["a", "b"]);
  });

  it("asks what is written beside a $ref as well as what the $ref names", () => {
    const { rows, exampleOf, fields } = reads({
      A,
      Alias: { ...named("A"), properties: { b: text } },
    });
    const beside = { ...named("A"), properties: { id: { type: "integer" } } };
    expect(rows(beside)).toEqual([
      ["a", "string", true],
      ["id", "integer", false],
    ]);
    expect(exampleOf({ ...beside, nullable: true })).toEqual({ a: "string", id: 0 });
    // Through another name too.
    expect(exampleOf(named("Alias"))).toEqual({ a: "string", b: "string" });
    // A description alone goes over the named schema's.
    const said = { properties: { x: { ...named("A"), description: "Mine." } } };
    expect(fields(said)[0]).toMatchObject({ type: "A", description: "Mine." });
  });

  it("ends on a $ref to itself", () => {
    const { exampleOf, fields } = reads({
      Loop: named("Loop"),
      Round: { ...named("Round"), properties: { a: text } },
    });
    expect(exampleOf(named("Loop"))).toBeNull();
    expect(exampleOf(named("Round"))).toEqual({ a: "string" });
    expect(fields(named("Loop"))).toEqual([]);
  });

  it("fits a oneOf and an anyOf beside each other", () => {
    const { exampleOf } = reads({});
    const [a, b, c] = [{ const: "a" }, { const: "b" }, { enum: ["c", "d"] }];
    expect(exampleOf({ oneOf: [a, b], anyOf: [c, b] })).toBe("b");
    expect(exampleOf({ oneOf: [a, b] })).toBe("a");
  });

  it("reads a schema that many others share once", () => {
    const levels = 60;
    const { exampleOf } = reads(
      Object.fromEntries([
        ["L0", A],
        ...Array.from({ length: levels }, (_, index) => {
          const below = named(`L${index}`);
          return [`L${index + 1}`, { allOf: [below, { ...below }] }];
        }),
      ]),
    );
    // Reading it once for each time it is named would be 2^60 times.
    expect(exampleOf(named(`L${levels}`))).toEqual({ a: "string" });
  });

  it("keeps a property called __proto__", () => {
    const { exampleOf, fields } = reads({});
    const part: Schema = JSON.parse('{"properties": {"__proto__": {"type": "string"}}}');
    for (const schema of [part, { allOf: [part, A] }]) {
      expect(fields(schema)[0]?.name).toBe("__proto__");
      expect(Object.keys(Object(exampleOf(schema)))[0]).toBe("__proto__");
    }
  });

  it("lists the fields of every member of a union, however many and however deep", () => {
    const { fields, exampleOf } = reads({
      A,
      B,
      C,
      AB: { oneOf: [named("A"), named("B")] },
      Lists: {
        oneOf: [
          { type: "array", items: named("A") },
          { type: "array", items: named("B") },
        ],
      },
    });
    const inside = (data: object) => {
      const [field] = fields({ oneOf: [{ properties: { data } }, { properties: { data } }] });
      return [
        field?.type,
        field?.children.map(({ name, required }) => `${name}${required ? "!" : ""}`),
      ];
    };
    const each = (...data: object[]) => {
      const [field] = fields({
        oneOf: data.map((one) => ({ type: "object", properties: { data: one } })),
      });
      return [
        field?.type,
        field?.children.map(({ name, required }) => `${name}${required ? "!" : ""}`),
      ];
    };
    expect(each(named("A"), named("B"), named("C"))).toEqual(["A | B | C", ["a", "b", "c"]]);
    expect(each(A, B, C)).toEqual(["object", ["a", "b", "c"]]);
    expect(inside({ oneOf: [named("AB"), named("C")] })).toEqual(["AB | C", ["a", "b", "c"]]);
    expect(inside(named("Lists"))).toEqual(["Lists", ["a", "b"]]);
    const both = { type: "object", required: ["a", "id"], properties: { a: text, id: text } };
    expect(each(both, A, { allOf: [named("A")] })).toEqual(["object | A", ["a!", "id"]]);
    expect(each(text, { type: ["string", "null"] }, { type: ["string", "null"] })).toEqual([
      "string | null",
      [],
    ]);
    // An example is of one member, and not a mix of them.
    expect(exampleOf(named("AB"))).toEqual({ a: "string" });
    expect(exampleOf({ properties: { x: text }, oneOf: [named("AB"), named("C")] })).toEqual({
      x: "string",
      a: "string",
    });
  });

  it("leaves a property of a union out only when every member marks it", () => {
    const { fields, exampleOf } = reads({});
    const marked = { type: "string", readOnly: true };
    const all = withIds(marked, { type: "integer", readOnly: true });
    expect(fields(all, "readOnly").map(({ name }) => name)).toEqual(["name"]);
    const some = withIds(marked, { type: "integer" });
    expect(fields(some, "readOnly").map(({ name, type }) => [name, type])).toEqual([
      ["id", "string | integer"],
      ["name", "string"],
    ]);
    const enums = withIds({ type: "string", enum: ["a"] }, { type: "string", enum: ["b", "a"] });
    expect(fields(enums)[0]?.values).toEqual(["a", "b"]);
    expect(exampleOf(enums)).toEqual({ id: "a", name: "string" });
  });

  it("lists only the members that fit the values written beside a union", () => {
    const { fields, exampleOf } = reads({
      Kinds: { type: "integer", oneOf: [1, 2, 3, 4].map((value) => ({ const: value })) },
      Two: { const: 2 },
      Named: { oneOf: [named("Two"), { const: 3 }] },
    });
    const kind = (value: number, kinds: string) => ({
      type: "object",
      properties: { type: { type: "integer", enum: [value], allOf: [named(kinds)] } },
    });
    const union = { oneOf: [kind(2, "Kinds"), kind(4, "Kinds")] };
    expect(fields(union)[0]?.values).toEqual(["2", "4"]);
    expect(exampleOf(union)).toEqual({ type: 2 });
    expect(fields({ oneOf: [kind(2, "Named"), kind(3, "Named")] })[0]?.values).toEqual(["2", "3"]);
    // Where no member fits, what is written beside the union still holds.
    expect(fields({ oneOf: [kind(9, "Kinds"), kind(2, "Kinds")] })[0]?.values).toEqual(["9", "2"]);
  });

  it.each([2, 5, 6, 40])("asks one of each of two unions of %i members", (count) => {
    const { fields, exampleOf } = reads({});
    const union = (letter: string) => ({
      anyOf: Array.from({ length: count }, (_, index) => ({
        type: "object",
        required: [`${letter}${index}`],
        properties: { [`${letter}${index}`]: { type: "string" } },
      })),
    });
    const schema = { allOf: [union("a"), union("b")] };
    expect(exampleOf(schema)).toEqual({ a0: "string", b0: "string" });
    expect(fields(schema)).toHaveLength(2 * count);
  });

  it("reads every member of a long union", () => {
    const { fields } = reads({});
    const values = Array.from({ length: 1000 }, (_, index) => index);
    const kind = { oneOf: values.map((value) => ({ const: value })) };
    expect(fields({ properties: { kind } })[0]?.values).toHaveLength(1000);
  });

  it("lists the values of maps in a union", () => {
    const { fields } = reads({});
    const rows = (...members: object[]) =>
      fields({ properties: { labels: { oneOf: members } } })[0]?.children.map(({ name, type }) => [
        name,
        type,
      ]);
    expect(rows(mapOf("string"), mapOf("integer"))).toEqual([[MAP_KEY, "string | integer"]]);
    expect(rows(mapOf("string"), text)).toEqual([[MAP_KEY, "string"]]);
    expect(rows(mapOf("string"), A)).toEqual([
      ["a", "string"],
      [MAP_KEY, "string"],
    ]);
  });

  it("knows a schema built on the union it is a member of", () => {
    const { rows, exampleOf } = reads({
      Pet: { type: "object", properties: { name: text }, oneOf: [named("Cat"), named("Dog")] },
      Cat: { allOf: [named("Pet"), { properties: { claws: text } }] },
      Dog: { allOf: [named("Pet"), { properties: { bark: text } }] },
    });
    const namesIn = (schema: Schema) => rows(schema).map(([name]) => name);
    expect(namesIn(named("Cat"))).toEqual(["name", "claws"]);
    expect(namesIn(named("Pet"))).toEqual(["name", "claws", "bark"]);
    expect(exampleOf(named("Dog"))).toEqual({ name: "string", bark: "string" });
    expect(exampleOf(named("Pet"))).toEqual({ name: "string", claws: "string" });
  });

  it("ends on unions that name each other without end", () => {
    const around = Array.from({ length: 12 }, (_, index) => named(`U${index}`));
    const { fields, exampleOf } = reads({
      A,
      B,
      F: { allOf: [{ oneOf: [named("F"), named("A")] }, { oneOf: [named("F"), named("B")] }] },
      X: { oneOf: [{ allOf: [named("X"), { minLength: 1 }] }, text] },
      ...Object.fromEntries(around.map((_, index) => [`U${index}`, { anyOf: around }])),
      ...Object.fromEntries(
        around.map((_, index) => [
          `V${index}`,
          {
            anyOf: around.map((_one, other) => ({
              allOf: [named(`V${other}`), { minLength: other }],
            })),
          },
        ]),
      ),
    });
    for (const name of ["F", "X", "U0", "V0"]) {
      const schema = { allOf: [named(name)], description: "d" };
      expect(fields({ properties: { v: schema } })[0]?.values).toEqual([]);
      expect(fields(schema).length).toBeLessThan(3);
    }
    expect(exampleOf({ allOf: [named("F")], description: "d" })).toEqual({
      a: "string",
      b: "string",
    });
    expect(exampleOf({ allOf: [named("X")], description: "d" })).toBe("string");
    expect(exampleOf(named("U0"))).toBeNull();
    expect(exampleOf(named("V0"))).toBeNull();
  });

  it("reads a list of no values as none", () => {
    const { exampleOf, fields } = reads({ Kind: { type: ["string", "null"], enum: ["a", null] } });
    const schema = { properties: { kind: { type: "string", enum: [], allOf: [named("Kind")] } } };
    expect(exampleOf(schema)).toEqual({ kind: "a" });
    expect(fields(schema)[0]?.values).toEqual(["a"]);
  });

  it("ends on a union that holds itself", () => {
    const { fields, exampleOf } = reads({
      Json: { anyOf: [text, named("Json")] },
      One: { oneOf: [named("Two"), text] },
      Two: { oneOf: [named("One"), { type: "integer" }] },
    });
    const schema = { type: "object", properties: { v: named("Json"), w: named("One") } };
    expect(fields(schema).map(({ type, values }) => [type, values])).toEqual([
      ["Json", []],
      ["One", []],
    ]);
    expect(exampleOf(schema)).toEqual({ v: "string", w: 0 });
  });

  it("lets through what either member of a union does", () => {
    const { fields } = reads({ A });
    const kinds = (...kind: object[]) =>
      fields({ oneOf: kind.map((k) => ({ type: "object", properties: { k } })) })[0];
    expect(kinds(text, { type: "string", enum: ["b"] })?.values).toEqual([]);
    expect(kinds({ type: "string", enum: ["b"] }, text)?.values).toEqual([]);
    expect(kinds(text, { type: "integer", description: "A number." })).toMatchObject({
      type: "string | integer",
      description: "A number.",
    });
    const nested = kinds(A, B);
    expect(nested?.type).toBe("object");
    expect(nested?.children.map(({ name, required }) => [name, required])).toEqual([
      ["a", false],
      ["b", false],
    ]);
    // What the object itself asks of a property holds for every member.
    const own = { type: "object", properties: { k: { description: "The kind." } } };
    const both = fields({ ...own, oneOf: [{ properties: { k: { enum: ["x"] } } }] })[0];
    expect(both).toMatchObject({ description: "The kind.", values: ["x"] });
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

const holds = (next: object) => {
  const own = createSchemaReader({
    List: { type: "object", required: ["next"], properties: { next } },
  });
  return own.exampleOf({ $ref: "#/List" });
};

const sixOf = (of: (at: number) => object) => ({
  anyOf: Array.from({ length: 6 }, (_, at) => of(at)),
});
const just = (value: number) => ({ type: "integer", enum: [value] });

const disagreeing = (more: object) => {
  const member = (at: number) => ({
    ...more,
    required: ["x"],
    properties: { x: { enum: [at] } },
  });
  return { allOf: [{ anyOf: [member(1), member(2)] }, { anyOf: [member(3), member(4)] }] };
};

const configured = (...values: unknown[]) => ({
  type: "object",
  required: ["config"],
  properties: { config: { enum: values } },
});

const choosing = (at: number, more: object = {}) => ({
  type: "object",
  required: ["x"],
  properties: { x: { enum: [at] } },
  ...more,
});

const having = (name: string) => ({
  type: "object",
  required: [name],
  properties: { [name]: { type: "string" } },
});

describe("exampleOf", () => {
  it("pairs only the members of two long unions whose properties agree", () => {
    const members = [
      sixOf((at) => ({ required: ["kind"], properties: { kind: just(at), value: just(at) } })),
      sixOf((at) => ({ required: ["value"], properties: { value: just(5 - at) } })),
    ];
    expect(reader.exampleOf({ allOf: members })).toEqual({ kind: 0, value: 0 });
  });

  it("pairs members whose properties disagree where the value need not be an object", () => {
    expect(reader.exampleOf(disagreeing({ type: "string", enum: ["auto"] }))).toBe("auto");
    expect(reader.exampleOf(disagreeing({ enum: ["auto"] }))).toBe("auto");
    const nullish = disagreeing({ type: ["object", "null"] });
    expect(reader.fields(nullish)).toEqual([]);
    expect(reader.exampleOf(nullish)).toBeNull();
    // An object that fits both goes before what is no object.
    const mixed = {
      allOf: [
        { anyOf: [choosing(1, { nullable: true }), choosing(2)] },
        { anyOf: [choosing(2), choosing(3, { nullable: true })] },
      ],
    };
    expect(reader.exampleOf(mixed)).toEqual({ x: 2 });
    expect(reader.fields(mixed).map(({ values }) => values)).toEqual([["2"]]);
    // In long unions, a pair that only null fits takes the place of no pair of objects.
    const six = { anyOf: [0, 1, 2, 3, 4, 5].map((at) => choosing(at, { nullable: true })) };
    const [field] = reader.fields({ allOf: [six, six] });
    expect(field?.values).toEqual(["0", "1", "2", "3", "4", "5"]);
  });

  it("keeps every value that is no object of long unions whose properties disagree", () => {
    const words = Array.from({ length: 50 }, (_, at) => `s${at}`);
    const both = {
      allOf: [
        { anyOf: words.map((word) => choosing(0, { type: "string", enum: [word] })) },
        { anyOf: [choosing(1, { type: "string" }), choosing(2, { type: "string" })] },
      ],
    };
    expect(reader.fields({ properties: { both } })[0]?.values).toEqual(words);
  });

  it("takes nothing but null from two members that only null fits", () => {
    const one = { anyOf: [{ type: "boolean", nullable: true }, { type: "string" }] };
    const other = { anyOf: [{ type: "string" }, { type: ["object", "null"] }] };
    for (const allOf of [
      [one, other],
      [other, one],
    ]) {
      expect(reader.exampleOf({ allOf })).toBe("string");
    }
    const apart = { anyOf: [{ type: "integer" }, { type: "object", nullable: true }] };
    for (const allOf of [
      [one, apart],
      [apart, one],
    ]) {
      expect(reader.exampleOf({ allOf })).toBeNull();
    }
    // Where one of them names no type, and where null is not among the values listed.
    const untyped = { required: ["x"], properties: { x: { type: "string" } } };
    const nothing = { anyOf: [untyped, { type: "integer" }], oneOf: [{ type: "null" }] };
    expect(reader.exampleOf(nothing)).toBeNull();
    const listed = { anyOf: [{ enum: ["a", "b"] }, { type: "integer" }] };
    const word = { anyOf: [{ type: "string" }, { type: "null" }] };
    expect(reader.typeOf({ anyOf: listed.anyOf, oneOf: word.anyOf })).not.toContain("null");
  });

  it("gives the object of an id or an object where the id is not allowed", () => {
    const [user, org] = ["User", "Org"].map((name) => ({ $ref: `#/components/schemas/${name}` }));
    const { exampleOf } = createSchemaReader({
      components: { schemas: { User: having("login"), Org: having("org") } },
    });
    const either = { anyOf: [user, org] };
    const idOrEither = { anyOf: [{ type: "string" }, user, org] };
    const listOrOne = { anyOf: [{ type: "array", items: user }, user] };
    for (const other of [idOrEither, listOrOne]) {
      expect(exampleOf({ allOf: [either, other] })).toEqual({ login: "string" });
      expect(exampleOf({ allOf: [other, either] })).toEqual({ login: "string" });
    }
  });

  it("pairs only members of two unions that name one type", () => {
    const numbers = [0, 1, 2, 3, 4].map((minimum) => ({ type: "number", minimum }));
    const strings = [0, 1, 2, 3, 4, 5].map((minLength) => ({ type: "string", minLength }));
    const long = { allOf: [{ anyOf: strings }, { anyOf: [...numbers, { type: "string" }] }] };
    expect(reader.exampleOf(long)).toBe("string");
    const whole = { allOf: [{ anyOf: [{ type: "integer" }] }, { anyOf: [...numbers] }] };
    expect(reader.exampleOf(whole)).toBe(0);
    const nullish = { type: "string", nullable: true };
    const either = { allOf: [{ anyOf: [nullish] }, { anyOf: [{ type: ["number", "null"] }] }] };
    expect(reader.exampleOf(either)).not.toBeUndefined();
  });

  it("knows listed values again that are lists or objects", () => {
    const on = { on: true, by: [1, 2] };
    const again = { by: [1, 2], on: true };
    const schema = {
      allOf: [
        { anyOf: [{ on: false }, [1], on].map((value) => configured(value)) },
        { anyOf: [[1, 2], { on: null }, again].map((value) => configured(value)) },
      ],
    };
    expect(reader.exampleOf(schema)).toEqual({ config: on });
  });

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

  it("puts what stands for nothing where a required thing would hold itself", () => {
    const list = { $ref: "#/List" };
    expect(holds({ anyOf: [list, { type: "null" }] })).toEqual({ next: null });
    expect(holds({ type: "array", nullable: true, items: list })).toEqual({ next: [] });
    expect(holds({ allOf: [list], nullable: true })).toEqual({ next: null });
    expect(holds({ allOf: [list] })).toEqual({ next: {} });
  });

  it("gives an example of a part to the properties it is of, and not to the whole", () => {
    const base = { type: "object", required: ["id"], properties: { id: { type: "integer" } } };
    const more = { required: ["name"], properties: { name: { type: "string", example: "Rex" } } };
    for (const said of [
      { example: { id: 5, name: "x" } },
      { examples: [{ id: 5 }] },
      { default: { id: 5 } },
    ]) {
      expect(reader.exampleOf({ allOf: [{ ...base, ...said }, more] })).toEqual({
        id: 5,
        name: "Rex",
      });
      // Beside nothing but words it is one of the whole.
      expect(
        reader.exampleOf({ allOf: [{ ...base, ...said }], description: "x", "x-a": 1 }),
      ).toMatchObject({ id: 5 });
    }
    expect(reader.exampleOf({ allOf: [base, more], example: { id: 9 } })).toEqual({ id: 9 });
  });

  it.each([
    [{ type: "integer", exclusiveMinimum: 0 }, 1],
    [{ type: "integer", minimum: 0, exclusiveMinimum: true }, 1],
    [{ type: "number", exclusiveMinimum: 1 }, 1.5],
    [{ type: "integer", maximum: -5 }, -5],
    [{ type: "integer", exclusiveMaximum: 0 }, -1],
    [{ type: "integer", minimum: -5, maximum: 5 }, 0],
    [{ type: "integer", exclusiveMinimum: -0.5 }, 0],
    [{ type: "integer", exclusiveMinimum: 1.5 }, 2],
    [{ type: "integer", exclusiveMinimum: 2 ** 53 }, 2 ** 53 + 2],
    [{ type: "number", exclusiveMinimum: 1, maximum: 1.5 }, 1.5],
    [
      { type: "number", exclusiveMinimum: 1.0000000000000002e308, maximum: 1.0000000000000004e308 },
      1.0000000000000004e308,
    ],
    [{ type: "integer", exclusiveMaximum: -(2 ** 53) }, -(2 ** 53) - 2],
    [{ type: "integer", maximum: -1.5 }, -2],
    [{ type: "integer", minimum: 3, exclusiveMinimum: 1 }, 3],
    [{ type: "number", exclusiveMinimum: -0.25, maximum: 0.1 }, 0],
    [{ type: "number", exclusiveMinimum: 0, maximum: 0.1 }, 0.05],
    // Where a half is less than the numbers are apart.
    [{ type: "number", exclusiveMinimum: 2 ** 51, maximum: 2 ** 51 + 0.5 }, 2 ** 51 + 0.5],
    [{ type: "number", exclusiveMinimum: 2 ** 60 }, 2 ** 60 + 256],
    [{ type: "number", exclusiveMaximum: -(2 ** 60) }, -(2 ** 60) - 256],
    [{ type: "number", exclusiveMinimum: 0, exclusiveMaximum: 0.5 }, 0.25],
    [{ type: "number", exclusiveMaximum: 0 }, -0.5],
    [{ type: "number", minimum: 0.2 }, 0.2],
    [{ type: "number", maximum: -0.2 }, -0.2],
    [{ type: "string", maxLength: 3 }, "str"],
    [{ type: "string", minLength: 8 }, "stringst"],
    [{ type: "string", minLength: 2 }, "string"],
    [{ allOf: [{ enum: ["a", "b"] }, { enum: ["b", "c"] }] }, "b"],
  ])("keeps to the limits of %j: %j", (schema, value) => {
    expect(reader.exampleOf(schema)).toBe(value);
  });

  it("holds no more properties than a schema lets it, the required ones first", () => {
    const properties = { a: { type: "string" }, b: { type: "string" }, c: { type: "string" } };
    const most = (maxProperties: number) =>
      reader.exampleOf({ type: "object", properties, required: ["c"], maxProperties });
    expect(most(1)).toEqual({ c: "string" });
    expect(most(2)).toEqual({ c: "string", a: "string" });
    expect(most(3)).toEqual({ a: "string", b: "string", c: "string" });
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
