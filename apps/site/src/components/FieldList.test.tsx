import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MAP_KEY, OPERATIONS, refusalOf, type Field } from "../api/spec";
import { fieldId } from "@davloom/docs-engine/reference";

/** The id of a field down a path of names, as nested lists build it. */
const idOf = (prefix: string, path: readonly string[]): string =>
  path.reduce((id, name) => fieldId(id, name), prefix);

/** The ids the first version gave: every character but `[A-Za-z0-9_.-]` as `_`. */
const firstId = (prefix: string, path: readonly string[]): string =>
  path.reduce((id, name) => `${id}-${name}`.replace(/[^A-Za-z0-9_.-]/g, "_"), prefix);

/** Every path of names down the fields of a list. */
const pathsOf = (fields: readonly Field[], above: readonly string[] = []): string[][] =>
  fields.flatMap((field) => [
    [...above, field.name],
    ...pathsOf(field.children, [...above, field.name]),
  ]);

/** The lists of an operation's page, each with its prefix. */
const listsOf = (operation: (typeof OPERATIONS)[number]) => [
  ["path", operation.pathParameters] as const,
  ["query", operation.queryParameters] as const,
  ["body", operation.body?.fields ?? []] as const,
  ...operation.responses.map(
    (response) => [`response-${response.status}`, response.fields] as const,
  ),
  ["refusal", refusalOf(operation)?.fields ?? []] as const,
];

describe("the id of a field's row", () => {
  it.each([
    ["path", ["id"], "path-id"],
    ["body", ["name"], "body-name"],
    ["refusal", ["error", "code"], "refusal-error-code"],
    ["response-200", ["items", "createdAt"], "response-200-items-createdAt"],
    ["body", ["snake_case.dotted"], "body-snake_case.dotted"],
    ["body", ["a b"], "body-a~000020b"],
    ["body", ["a-b"], "body-a~00002db"],
    ["body", ["a~b"], "body-a~00007eb"],
    ["body", ["名前"], "body-~00540d~00524d"],
    ["body", ["🙂"], "body-~01f642"],
    ["body", ["a", "b-c"], "body-a-b~00002dc"],
    ["body", ["a-b", "c"], "body-a~00002db-c"],
  ])("under %s, down %j, is %s", (prefix, path, id) => {
    expect(idOf(prefix, path)).toBe(id);
  });

  it("is what it was for every field of the API, so no link to one breaks", () => {
    for (const operation of OPERATIONS) {
      for (const [prefix, fields] of listsOf(operation)) {
        // The values of a map are listed since, under a name no field has: no link to them broke.
        for (const path of pathsOf(fields).filter((names) => !names.includes(MAP_KEY))) {
          expect(idOf(prefix, path)).toBe(firstId(prefix, path));
        }
      }
    }
  });

  it("differs for two different paths of names", () => {
    const name = fc.oneof(
      fc.string({ maxLength: 6 }),
      fc.string({
        unit: fc.constantFrom("a", "b", "-", "_", ".", "~", " ", "0", "é", "名"),
        maxLength: 6,
      }),
    );
    const path = fc.array(name, { minLength: 1, maxLength: 4 });
    fc.assert(
      fc.property(path, path, (left, right) => {
        fc.pre(JSON.stringify(left) !== JSON.stringify(right));
        expect(idOf("body", left)).not.toBe(idOf("body", right));
      }),
      { numRuns: 2000 },
    );
  });

  it("is a valid fragment of an address: no space, no `#`, nothing a browser escapes", () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { minLength: 1, maxLength: 3 }), (path) => {
        const id = idOf("body", path);
        expect(id).toMatch(/^[A-Za-z0-9_.~-]+$/);
        expect(encodeURIComponent(id)).toBe(id);
      }),
    );
  });
});
