import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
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
      }),
    );
  });
});
