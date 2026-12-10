import { describe, expect, it } from "vitest";
import { markdownOfMdx } from "./mdxMarkdown";

// The Markdown of an MDX page is its source less its code: each case is the file and what is left.
const CASES: readonly (readonly [string, string, string])[] = [
  ["a file with no code", "# Title\n\nText.\n", "# Title\n\nText.\n"],
  ["an import at the top", 'import { A } from "./a";\n\n# Title\n', "# Title\n"],
  [
    "an import over several lines",
    'import {\n  A,\n  B,\n} from "./a";\n\n# Title\n\nText.\n',
    "# Title\n\nText.\n",
  ],
  ["an export", '# Title\n\nexport const version = "1";\n\nText.\n', "# Title\n\nText.\n"],
  [
    "an import and an export one after the other",
    'import A from "./a";\nexport const b = 1;\n\n# Title\n',
    "# Title\n",
  ],
  ["a comment of its own", "# Title\n\n{/* a note */}\n\nText.\n", "# Title\n\nText.\n"],
  [
    "a comment inside a component",
    "# Title\n\n<Callout>\n\n{/* a note */}\n\nText.\n\n</Callout>\n",
    "# Title\n\n<Callout>\n\nText.\n\n</Callout>\n",
  ],
  [
    "an expression that is code, which stays",
    "# Title\n\nThe answer is {1 + 1}.\n",
    "# Title\n\nThe answer is {1 + 1}.\n",
  ],
  [
    "components, which stay as they were written",
    '# Title\n\n<Tabs>\n<Tab title="a">One</Tab>\n</Tabs>\n',
    '# Title\n\n<Tabs>\n<Tab title="a">One</Tab>\n</Tabs>\n',
  ],
  [
    "the word import inside a code fence",
    "# Title\n\n```js\nimport x from 'y';\n```\n",
    "# Title\n\n```js\nimport x from 'y';\n```\n",
  ],
  ["a file that is only code", 'import A from "./a";\n', ""],
];

describe("markdownOfMdx", () => {
  it.each(CASES)("keeps the Markdown of %s", (_, source, markdown) => {
    expect(markdownOfMdx(source)).toBe(markdown);
  });

  it.each([
    ["an unclosed component", "# Title\n\n<Callout>\n\nText.\n"],
    ["an expression that is no JavaScript", "# Title\n\n{1 +}\n"],
  ])("stops on %s, naming the file", (_, source) => {
    expect(() => markdownOfMdx(source, "content/page.mdx")).toThrow();
  });
});
