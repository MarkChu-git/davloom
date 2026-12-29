import { describe, expect, it } from "vitest";
import { operationMarkdown } from "./markdown";
import { curlOf } from "./requests";
import { operationText } from "../i18n/messages/content";
import { OPERATIONS, refusalOf, successOf, type Field } from "./spec";

const names = (fields: readonly Field[]): string[] =>
  fields.flatMap((field) => [field.name, ...names(field.children)]);

/** What starts each line: a heading's marks, a list item's name, a fence, or nothing. */
const shape = (text: string) =>
  text.split("\n").map((line) => /^(#+ |\s*- `[^`]*`|```|)/.exec(line)?.[0] ?? "");

const marked = (text: string) => shape(text).filter((mark) => mark !== "");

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

  it.each(OPERATIONS.map((operation) => [operation.id, operation] as const))(
    "writes %s in Chinese with the same parts, fields and examples",
    (_id, operation) => {
      const english = operationMarkdown(operation);
      const chinese = operationMarkdown(operation, "zh-CN");
      const { title, summary } = operationText(operation, "zh-CN");
      // A summary that is the title again is not written twice.
      const start = summary === title ? `# ${title}` : `# ${title}\n\n${summary}`;
      expect(chinese.startsWith(`${start}\n\n\`${operation.method} `)).toBe(true);
      // The same headings, list items and code, line for line.
      expect(marked(chinese)).toEqual(marked(english));
      expect(chinese).toContain(operation.isPublic ? "无需登录。" : "需要先登录");
      for (const heading of ["Path parameters", "Request body", "Responses", "Example request"]) {
        expect(chinese).not.toContain(`## ${heading}`);
      }
      expect(chinese).toContain(curlOf(operation));
    },
  );

  it("writes a field's facts and its values with Chinese punctuation", () => {
    const chinese = operationMarkdown(
      OPERATIONS.find((operation) => operation.id === "postKeys")!,
      "zh-CN",
    );
    expect(chinese).toContain("- `id`（string，必填）\n");
    expect(chinese).toContain("- `key`（string，必填）：密钥内容，只在这次回答里显示。");
    expect(chinese).toMatch(/可取值：`too_short`、`too_long`、/);
  });
});
