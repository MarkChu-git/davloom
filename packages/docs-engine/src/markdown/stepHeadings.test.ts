import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fenceAfter } from "./headings";
import { matchDirective } from "./prepare";
import { stepHeadings, stepTitle } from "./stepHeadings";

describe("a heading that is a step", () => {
  it.each([
    ["Install [step]", "Install"],
    ["Install [step] now", "Install now"],
    ["1. Install", "Install"],
    ["12. Sign in", "Sign in"],
    ["Install", undefined],
    ["1.Install", undefined],
    ["Version 1. Notes", undefined],
    ["Escaped \\[step]", undefined],
  ])("reads %j", (text, title) => {
    expect(stepTitle(text)).toBe(title);
  });
});

/**
 * Each line that is no heading, no blank and no `steps` container, with the containers around it
 * other than `steps`, read as the renderer reads them.
 */
const contexts = (markdown: string): string[] => {
  const stack: string[] = [];
  const out: string[] = [];
  let fence: string | undefined;
  for (const row of markdown.split("\n")) {
    const before = fence;
    fence = fenceAfter(row, fence);
    const inCode = before !== undefined || fence !== undefined;
    const around = stack.filter((name) => name !== ":::steps").join(" > ");
    if (!inCode && matchDirective(row) !== undefined) {
      if (row !== ":::steps") out.push(`${around} | ${row}`);
      stack.push(row);
    } else if (!inCode && /^:{3,}[ \t]*$/.test(row)) {
      const closed = stack.pop();
      if (closed !== ":::steps") out.push(`${around} | close`);
    } else if (row !== "" && (inCode || !/^ {0,3}#/.test(row))) {
      out.push(`${around} | ${row}`);
    }
  }
  return out;
};

describe("steps written as headings", () => {
  it.each([
    [
      "the tag, as Fumadocs writes it",
      "Intro\n\n### Install [step]\n\nRun it.\n\n### Sign in [step]\n\nOpen it.",
      "Intro\n\n\n:::steps\n\n### Install\n\nRun it.\n\n### Sign in\n\nOpen it.\n\n:::\n",
    ],
    [
      "a number and a dot",
      "## 1. Install\nRun it.\n## 2. Sign in",
      "\n:::steps\n\n## Install\nRun it.\n## Sign in\n\n:::\n",
    ],
    [
      "a list that ends at a higher heading",
      "### A [step]\na\n## Next\nb",
      "\n:::steps\n\n### A\na\n\n:::\n\n## Next\nb",
    ],
    [
      "a list that ends at a heading of its level that is no step",
      "### A [step]\na\n### Notes\nb",
      "\n:::steps\n\n### A\na\n\n:::\n\n### Notes\nb",
    ],
    [
      "a smaller heading that stays in its step",
      "### A [step]\n#### Detail\na\n### B [step]",
      "\n:::steps\n\n### A\n#### Detail\na\n### B\n\n:::\n",
    ],
    [
      "deeper steps, which make a list inside their step",
      "# A [step]\n## A1 [step]\n## A2 [step]\n# B [step]",
      "\n:::steps\n\n# A\n\n:::steps\n\n## A1\n## A2\n\n:::\n\n# B\n\n:::\n",
    ],
    [
      "a title that reads as a step again, which stays text",
      "### 1. 2. Notes\n### 2. [step] here [step]",
      "\n:::steps\n\n### 2\\. Notes\n### \\[step] here \\[step]\n\n:::\n",
    ],
    [
      "steps in tabs, which end where their tab does",
      ":::tabs\n:::tab{title=A}\n### One [step]\na\n### Two [step]\nb\n:::\n:::tab{title=B}\nc\n:::\n:::\nAfter",
      ":::tabs\n:::tab{title=A}\n\n:::steps\n\n### One\na\n### Two\nb\n\n:::\n\n:::\n:::tab{title=B}\nc\n:::\n:::\nAfter",
    ],
    [
      "steps in a callout, which end where it does",
      ":::tip\n## 1. One\n## 2. Two\n:::\nAfter\n## 3. Three",
      ":::tip\n\n:::steps\n\n## One\n## Two\n\n:::\n\n:::\nAfter\n\n:::steps\n\n## Three\n\n:::\n",
    ],
    [
      "a callout inside a step, whose headings stay its own",
      "### A [step]\n:::tip\n### Inside\n:::\n### B [step]",
      "\n:::steps\n\n### A\n:::tip\n### Inside\n:::\n### B\n\n:::\n",
    ],
    [
      "a list before a container or a code block that never closes",
      "### A [step]\n:::tip\nx\n### B [step]\n```\ny",
      "\n:::steps\n\n### A\n\n:::\n\n:::tip\nx\n\n:::steps\n\n### B\n\n:::\n\n```\ny",
    ],
    [
      "a heading in a code block, which is code",
      "```md\n### A [step]\n```",
      "```md\n### A [step]\n```",
    ],
  ])("writes %s as a container", (_name, markdown, expected) => {
    expect(stepHeadings(markdown)).toBe(expected);
  });

  it("leaves Markdown with no step heading as it was, and reads its own output the same", () => {
    const line = fc.oneof(
      fc.constantFrom(
        "",
        "text",
        "```",
        "### Title",
        "### Step [step]",
        "## 1. One",
        "## 1. 2. Two [step]",
        "# Top",
        ":::tab",
        ":::tip",
        ":::",
      ),
      fc.string({ maxLength: 12 }),
    );
    fc.assert(
      fc.property(fc.array(line, { maxLength: 30 }), (lines) => {
        const markdown = lines.join("\n");
        const once = stepHeadings(markdown);
        // Once written as containers, nothing is a step heading any more.
        expect(stepHeadings(once)).toBe(once);
        if (!/\[step\]|^#{1,6}\s+\d+\.\s/m.test(markdown)) expect(once).toBe(markdown);
        // Every line that is no heading keeps the containers around it: no closing line moves.
        expect(contexts(once)).toEqual(contexts(markdown));
      }),
      { numRuns: 500 },
    );
  });
});
