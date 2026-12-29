import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { OPERATIONS } from "./spec";
import { typeScriptOf } from "./typescript";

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
    expect(typeScriptOf(schema, "T")).toBe(`${code}\n`);
  });

  it("names a named schema by its own name, then each schema it points to once", () => {
    const code = typeScriptOf({ $ref: "#/components/schemas/Backend" }, "T");
    expect(code.startsWith("export interface Backend {\n")).toBe(true);
    expect(code).not.toContain("export type T");
    expect(code.match(/export (interface|type) Usage\b/g)).toHaveLength(1);
    // A union of objects is a type, not an interface.
    expect(code).toContain("export type BackendStatus = {");
  });

  it("writes the descriptions in the page's language", () => {
    const code = typeScriptOf({ $ref: "#/components/schemas/CreatedKey" }, "T", "zh-CN");
    expect(code).toContain("/** 密钥内容，只在这次回答里显示。 */");
    expect(typeScriptOf({ $ref: "#/components/schemas/CreatedKey" }, "T")).toContain(
      "/** The secret, shown only in this answer. */",
    );
  });
});

describe("the TypeScript of every body and answer", () => {
  const directory = mkdtempSync(join(tmpdir(), "davloom-typescript-"));
  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  /** Each body and 2xx answer of the API, with the example the page shows for it. */
  const cases = OPERATIONS.flatMap((op) => [
    ...(op.body === undefined
      ? []
      : [{ id: `${op.id}Body`, schema: op.body.schema, example: op.body.example }]),
    ...op.responses.flatMap((response) =>
      response.schema === undefined || !response.status.startsWith("2")
        ? []
        : [
            {
              id: `${op.id}${response.status}`,
              schema: response.schema,
              example: response.example,
            },
          ],
    ),
  ]);

  it("is TypeScript that the compiler accepts, and the example the page shows has that type", () => {
    expect(cases.length).toBeGreaterThan(20);
    // Each in a module of its own, as a reader pastes it, with the example given its type.
    const files = cases.map(({ id, schema, example }) => {
      const file = join(directory, `${id}.ts`);
      const code = typeScriptOf(schema, "Root");
      const root = code.startsWith("export type Root")
        ? "Root"
        : /export \w+ (\w+)/.exec(code)?.[1];
      writeFileSync(
        file,
        `${code}\nexport const example: ${root} = ${JSON.stringify(example, null, 2)};\n`,
      );
      return file;
    });
    const typescript = dirname(createRequire(import.meta.url).resolve("typescript/package.json"));
    const tsc = join(typescript, "bin", "tsc");
    const result = spawnSync(
      process.execPath,
      [
        tsc,
        "--ignoreConfig",
        "--noEmit",
        "--strict",
        "--target",
        "es2022",
        "--module",
        "esnext",
        ...files,
      ],
      { encoding: "utf8" },
    );
    expect(`${result.stdout}${result.stderr}`).toBe("");
    expect(result.status).toBe(0);
  }, 60_000);
});
