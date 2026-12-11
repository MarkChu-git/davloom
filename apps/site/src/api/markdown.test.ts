import { describe, expect, it } from "vitest";
import { operationMarkdown } from "./markdown";
import { curlOf } from "./requests";
import { OPERATIONS, refusalOf, successOf, type Field } from "./spec";

const names = (fields: readonly Field[]): string[] =>
  fields.flatMap((field) => [field.name, ...names(field.children)]);

describe("operationMarkdown", () => {
  it.each(OPERATIONS.map((operation) => [operation.id, operation] as const))(
    "writes %s with everything its page shows",
    (_id, operation) => {
      const text = operationMarkdown(operation);
      expect(text.startsWith(`# ${operation.title}\n\n${operation.summary}\n\n`)).toBe(true);
      expect(text).toContain(`\`${operation.method} ${operation.path}\``);
      expect(text).toContain(operation.isPublic ? "No sign-in needed." : "Sign-in required");
      for (const name of names([
        ...operation.pathParameters,
        ...operation.queryParameters,
        ...(operation.body?.fields ?? []),
        ...(successOf(operation)?.fields ?? []),
        ...(refusalOf(operation)?.fields ?? []),
      ])) {
        expect(text).toContain(`\`${name}\` (`);
      }
      for (const response of operation.responses)
        expect(text).toContain(`- \`${response.status}\`: `);
      expect(text).toContain(curlOf(operation));
      const example = successOf(operation)?.example;
      if (example !== undefined) expect(text).toContain(JSON.stringify(example, null, 2));
      expect(text.endsWith("\n")).toBe(true);
      expect(text).not.toMatch(/\n{3}/);
      expect(text).not.toMatch(/\):\n/);
    },
  );

  it("indents a field's own fields under it", () => {
    const nested = OPERATIONS.find((operation) =>
      (refusalOf(operation)?.fields ?? []).some((field) => field.children.length > 0),
    );
    expect(nested).toBeDefined();
    if (nested === undefined) return;
    expect(operationMarkdown(nested)).toMatch(/\n- `error` \([^\n]*\n {2}- `code` \(/);
  });
});
