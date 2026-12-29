import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PETSTORE } from "./petstore.testing";
import { readOpenApi } from "./reference";
import { createSchemaReader } from "./schema";
import { typeScriptOf } from "./typescript";

const reference = readOpenApi(PETSTORE);
const { reader } = reference;
const PET = { $ref: "#/components/schemas/Pet" };

const named = (name: string) => ({ $ref: `#/components/schemas/${name}` });

/** The schema after one in a chain of them. */
const next = (at: number) => ({ $ref: `#/components/schemas/S${at + 1}` });

describe("typeScriptOf", () => {
  it.each([
    [{ type: "string" }, "export type T = string;"],
    [{ type: "integer" }, "export type T = number;"],
    [{ type: "boolean" }, "export type T = boolean;"],
    [{}, "export type T = unknown;"],
    [{ type: "string", enum: ["a", "b"] }, 'export type T = "a" | "b";'],
    [{ anyOf: [{ type: "string" }, { type: "null" }] }, "export type T = string | null;"],
    [{ anyOf: [{ type: "string" }, { type: "string" }] }, "export type T = string;"],
    [{ type: "array", items: { type: "number" } }, "export type T = number[];"],
    [
      { type: "array", items: { anyOf: [{ type: "string" }, { type: "number" }] } },
      "export type T = (string | number)[];",
    ],
    [{ type: ["string", "null"] }, "export type T = string | null;"],
    [{ type: "string", nullable: true, enum: ["a", null] }, 'export type T = "a" | null;'],
    [{ oneOf: [{ const: 1 }, { const: "b" }] }, 'export type T = 1 | "b";'],
    [
      { $ref: "#/components/schemas/No", nullable: true },
      "export type T = No | null;\n\nexport type No = unknown;",
    ],
    [
      { type: "array", prefixItems: [{ type: "string" }, { type: "number" }], items: false },
      "export type T = [string?, number?];",
    ],
    [
      { type: "array", prefixItems: [{ type: "string" }] },
      "export type T = [string?, ...unknown[]];",
    ],
    [
      { type: "array", prefixItems: [{ type: "string" }], items: { type: ["number", "null"] } },
      "export type T = [string?, ...(number | null)[]];",
    ],
    [
      { allOf: [{ enum: ["a", "b"] }, { type: "string" }, {}] },
      'export type T = ("a" | "b") & string;',
    ],
    [{ allOf: [{}] }, "export type T = unknown;"],
    [
      { properties: { a: {} }, anyOf: [{ type: "null" }, { type: "string" }] },
      "export type T = string | null;",
    ],
    // Properties ask nothing of a value that is no object.
    [
      {
        properties: { a: {} },
        anyOf: [{ type: ["string", "null"] }, { type: "object", properties: { b: {} } }],
      },
      "export type T = string | null | {\n  a?: unknown;\n} & ({\n  b?: unknown;\n});",
    ],
    [
      {
        properties: { a: {} },
        anyOf: [{ type: ["object", "string"], anyOf: [{ type: "string" }, { type: "object" }] }],
      },
      "export type T = {\n  a?: unknown;\n} & (string | Record<string, unknown>);",
    ],
    // Two unions that both hold keep every pair of their members.
    [
      { anyOf: [{ enum: [1] }, { enum: [2] }], oneOf: [{ enum: [2] }, { enum: [3] }] },
      "export type T = (2 | 3) & (1 | 2);",
    ],
    [
      {
        type: ["object", "null"],
        properties: { a: {} },
        oneOf: [{ required: ["a"] }, { type: "null" }],
      },
      "export type T = {\n  a?: unknown;\n} | null;",
    ],
    [{ properties: { a: {} } }, "export type T = {\n  a?: unknown;\n};"],
    [{ type: "null" }, "export type T = null;"],
    [
      { type: ["object", "null"], properties: { a: { type: "string" } }, required: ["a"] },
      "export type T = {\n  a: string;\n} | null;",
    ],
    [
      { nullable: true, allOf: [{ $ref: "#/components/schemas/No" }] },
      "export type T = No | null;\n\nexport type No = unknown;",
    ],
    [{ type: "object" }, "export type T = Record<string, unknown>;"],
    [{ type: "object", additionalProperties: false }, "export type T = Record<string, never>;"],
    [{ type: "object", additionalProperties: true }, "export type T = Record<string, unknown>;"],
    [
      { type: "object", additionalProperties: { type: "number" } },
      "export type T = {\n  [key: string]: number;\n};",
    ],
    [
      {
        type: "object",
        properties: { a: { type: "string", description: "Say a." }, "b-c": { type: "number" } },
        required: ["a"],
        additionalProperties: { type: "number" },
      },
      'export type T = {\n  /** Say a. */\n  a: string;\n  "b-c"?: number;\n  [key: string]: unknown;\n};',
    ],
    [
      {
        type: "object",
        properties: { a: { type: "string", description: "Ends */ here\nand on" } },
      },
      "export type T = {\n  /** Ends *\\/ here\n   * and on */\n  a?: string;\n};",
    ],
  ])("writes %j", (schema, code) => {
    expect(typeScriptOf(reader, schema, "T")).toBe(`${code}\n`);
  });

  it("reads a schema that many others share once", () => {
    const DEPTH = 40;
    const names = Array.from({ length: DEPTH }, (_, at) => [
      `S${at}`,
      { anyOf: [next(at), { anyOf: [next(at), next(at)] }] },
    ]);
    const schemas = { ...Object.fromEntries(names), [`S${DEPTH}`]: { type: "string" } };
    const shared = readOpenApi({ paths: {}, components: { schemas } }).reader;
    const asked = vi.spyOn(shared, "pointedTo");
    const schema = { properties: { a: {} }, anyOf: [next(-1), { type: "null" }] };
    expect(typeScriptOf(shared, schema, "T")).toContain("export type T = S0 | null;");
    expect(asked.mock.calls.length).toBeLessThan(2000);
  });

  it("names a named schema by its own name, then each schema it points to once", () => {
    expect(typeScriptOf(reader, PET, "T", { describe: (text) => text.toUpperCase() })).toBe(
      `/** AN ANIMAL AT THE STORE. */
export type Pet = Animal & {
  id: number;
  pin?: string;
  kind?: "cat" | "dog";
  weight?: number | null;
  parent?: Pet;
};

export interface Animal {
  /** WHAT IT IS CALLED. */
  name: string;
  born?: string | null;
}
`,
    );
  });

  it("gives a named schema that may be null a type beside its own", () => {
    const code = typeScriptOf(
      createSchemaReader({ components: { schemas: { Body: { type: "string" } } } }),
      { $ref: "#/components/schemas/Body", nullable: true },
      "Body",
    );
    expect(code).toBe("export type Body = Body2 | null;\n\nexport type Body2 = string;\n");
  });

  it.each([
    ["beside a $ref", { $ref: "#/components/schemas/Named", enum: ["x"] }, 'Named & "x"'],
    [
      "beside a $ref that may be null",
      { $ref: "#/components/schemas/Named", enum: ["x"], nullable: true },
      '(Named & "x") | null',
    ],
    ["beside an allOf", { enum: ["x", "y"], allOf: [{ type: "string" }] }, 'string & ("x" | "y")'],
    [
      "beside parts that name no type",
      { type: "string", anyOf: [{ minLength: 1 }, { format: "email" }] },
      "string",
    ],
    ["as objects", { enum: [{ a: 1 }, { a: 2 }] }, '{"a":1} | {"a":2}'],
  ])("keeps the values and the type written %s", (_where, schema, type) => {
    const read = createSchemaReader({
      components: {
        schemas: { Named: { type: "string" }, Listed: { enum: [{ a: 1 }, { a: 2 }] } },
      },
    });
    expect(typeScriptOf(read, schema, "Body")).toMatch(`export type Body = ${type};\n`);
    // An interface takes no union.
    expect(typeScriptOf(read, { $ref: "#/components/schemas/Listed" }, "Listed")).toBe(
      'export type Listed = {"a":1} | {"a":2};\n',
    );
  });

  it("gives each schema a name TypeScript takes and no other has", () => {
    const own = createSchemaReader({
      components: {
        schemas: {
          "a-b": {},
          a_b: {},
          string: {},
          package: {},
          Record: {},
          "2nd": {},
          T: { type: "string" },
        },
      },
    });
    const list = ["a-b", "a_b", "string", "package", "Record", "2nd", "T", "as", "keyof"].map(
      (name) => ({
        $ref: `#/components/schemas/${name}`,
      }),
    );
    const code = typeScriptOf(own, { anyOf: list }, "T");
    expect(code).toContain(
      "export type T = a_b | a_b2 | string_ | package_ | Record_ | _2nd | T2 | as_ | keyof_;",
    );
    expect(code).toContain("export type T2 = string;");
  });
});

describe("the TypeScript of a document", () => {
  const directory = mkdtempSync(join(tmpdir(), "docs-engine-typescript-"));
  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  it("gives a schema that is only itself a type the compiler takes", () => {
    const { reader: loops } = readOpenApi({
      components: {
        schemas: {
          Loop: named("Loop"),
          One: named("Two"),
          Two: { anyOf: [{ type: "string" }, named("One")] },
          // These are types: a list and an object of themselves.
          List: { type: "array", items: named("List") },
          Node: { type: "object", properties: { next: named("Node") } },
        },
      },
    });
    const typeOf = (name: string) => typeScriptOf(loops, named(name), "T").trim();
    expect(typeOf("Loop")).toBe("export type Loop = unknown;");
    expect(typeOf("One")).toBe("export type One = Two;\n\nexport type Two = unknown;");
    expect(typeOf("List")).toBe("export type List = List[];");
    expect(typeOf("Node")).toBe("export interface Node {\n  next?: Node;\n}");
  });

  it("keeps all it can of a base that lists its kinds, whichever is asked for first", () => {
    const kind = (property: string) => ({
      allOf: [named("Pet"), { type: "object", properties: { [property]: { type: "string" } } }],
    });
    const { reader: pets } = readOpenApi({
      components: {
        schemas: {
          Pet: {
            type: "object",
            properties: { kind: { type: "string" } },
            oneOf: [named("Cat"), named("Dog")],
          },
          Cat: kind("claws"),
          Dog: kind("tail"),
          Value: { anyOf: [{ type: "string" }, named("Value")] },
          Maybe: { anyOf: [{ type: "string" }, { ...named("Maybe"), nullable: true }] },
          Base: {
            type: "object",
            nullable: true,
            properties: { kind: { type: "string" } },
            oneOf: [named("Kid")],
          },
          Kid: {
            nullable: true,
            allOf: [named("Base"), { type: "object", properties: { toy: { type: "string" } } }],
          },
          Holder: { type: "object", properties: { pet: named("Pet"), cat: named("Cat") } },
        },
      },
    });
    const typeOf = (name: string) => typeScriptOf(pets, named(name), "T").trim();
    const pet = "{\n  kind?: string;\n}";
    const cat = "export type Cat = Pet & {\n  claws?: string;\n};";
    expect(typeOf("Pet")).toMatch(/^export (?:interface Pet|type Pet =) /);
    expect(typeOf("Pet")).toContain(pet);
    expect(typeOf("Cat")).toContain(cat);
    expect(typeOf("Cat")).toContain(pet);
    expect(typeOf("Holder")).toContain(cat);
    expect(typeOf("Value")).toBe("export type Value = string;");
    // A type that may be null still says so.
    expect(typeOf("Maybe")).toBe("export type Maybe = string | null;");
    expect(typeOf("Base")).toBe(`export type Base = ${pet} | null;`);
    expect(typeOf("Kid")).toContain("export type Kid = Base & {\n  toy?: string;\n} | null;");
    expect(typeOf("Kid")).toContain(`export type Base = ${pet} | null;`);
  });

  it("ends for a union of nothing but null", () => {
    const only = { properties: { a: {} }, nullable: true };
    for (const key of ["anyOf", "oneOf"]) {
      expect(typeScriptOf(reader, { ...only, [key]: [{ type: "null" }] }, "T")).toBe(
        "export type T = null;\n",
      );
    }
    const both = { ...only, anyOf: [named("Pet")], oneOf: [{ type: "null" }] };
    expect(typeScriptOf(reader, both, "T")).toBe("export type T = null;\n");
  });

  it("looks up a long chain of names once, and finds the loop at its end", () => {
    const chain = (end: object) =>
      readOpenApi({
        components: {
          schemas: Object.fromEntries(
            Array.from({ length: 500 }, (_, at) => [
              `A${at}`,
              at === 499 ? end : named(`A${at + 1}`),
            ]),
          ),
        },
      }).reader;
    const straight = chain({ type: "string" });
    let count = 0;
    const counted = {
      ...straight,
      pointedTo: (ref: string) => {
        count += 1;
        return straight.pointedTo(ref);
      },
    };
    expect(typeScriptOf(counted, named("A0"), "T")).toContain("export type A499 = string;");
    expect(count).toBeLessThan(3000);
    const looped = typeScriptOf(
      chain({ anyOf: [named("A498"), { type: "string" }] }),
      named("A0"),
      "T",
    );
    expect(looped).toContain("export type A0 = A1;");
    expect(looped).toContain("export type A498 = A499;");
    expect(looped).toContain("export type A499 = unknown;");
  });

  it("is what the compiler accepts, and the examples have the types", () => {
    const cases = reference.operations.flatMap(({ id, body, responses }) => [
      ...(body === undefined ? [] : [{ name: `${id}Body`, ...body }]),
      ...responses.flatMap(({ status, schema, example }) =>
        schema === undefined ? [] : [{ name: `${id}${status}`, schema, example }],
      ),
    ]);
    expect(cases.length).toBeGreaterThan(4);
    const files = cases.map(({ name, schema, example }) => {
      const file = join(directory, `${name}.ts`);
      const code = typeScriptOf(reader, schema, "Root");
      const root = /export \w+ (\w+)/.exec(code)?.[1];
      // A request leaves out what is read only, so its example is a part of the type.
      writeFileSync(
        file,
        `${code}\nexport const example: Partial<${root}> = ${JSON.stringify(example)};\n`,
      );
      return file;
    });
    const typescript = dirname(createRequire(import.meta.url).resolve("typescript/package.json"));
    const flags = "--ignoreConfig --noEmit --strict --target es2022 --module esnext".split(" ");
    const result = spawnSync(
      process.execPath,
      [join(typescript, "bin", "tsc"), ...flags, ...files],
      { encoding: "utf8" },
    );
    expect(`${result.stdout}${result.stderr}`).toBe("");
    expect(result.status).toBe(0);
  }, 60_000);
});
