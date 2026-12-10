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
  ["a comment of its own", "# Title\n\n{/* a note */}\n\nText.\n", "# Title\n\n\nText.\n"],
  [
    "a comment inside a component",
    "# Title\n\n<Callout>\n\n{/* a note */}\n\nText.\n\n</Callout>\n",
    "# Title\n\n<Callout>\n\n\nText.\n\n</Callout>\n",
  ],
  // A comment alone on its line goes with its line, its quote mark and its indent included, and
  // through one line break only; one that shares a line goes alone.
  [
    "a comment on the first line of a quote",
    "> {/* note */}\n> Quoted text.\n",
    "> Quoted text.\n",
  ],
  [
    "a comment between two lines of a quote",
    "> One.\n> {/* note */}\n> Two.\n",
    "> One.\n> Two.\n",
  ],
  [
    "an indented comment inside a component, which leaves the next line as it was",
    "<Callout>\n    {/* note */}\nText.\n</Callout>\n",
    "<Callout>\nText.\n</Callout>\n",
  ],
  ["a comment that ends a line of text", "Text. {/* note */}\n", "Text. \n"],
  ["a comment that starts a line of text", "{/* note */} Text.\n", " Text.\n"],
  ["a comment on the last line, with no line break", "Text.\n\n{/* note */}", "Text.\n\n"],
  [
    "a comment over several lines",
    "# Intro\n\n{/*\n# Setup\nold\n*/}\n\n## Setup\n",
    "# Intro\n\n\n## Setup\n",
  ],
  // An import or an export anywhere in the page is code.
  ["an export between two headings", "# T\n\nexport const x = 1\n\n## U\n", "# T\n\n## U\n"],
  // A heading's text is what a reader sees: no tags, no comments.
  ["a component in a heading", "## Use <Badge>new</Badge>\n", "## Use new\n"],
  ["a component with no children in a heading", "## Icon <Star /> here\n", "## Icon  here\n"],
  ["components inside each other in a heading", "## <A>a <B>b</B></A>\n", "## a b\n"],
  ["a comment in a heading", "## Hello {/* x */}\n", "## Hello \n"],
  // A line of code that would read as a heading or a fence is moved off the start of its line.
  ["a template literal with a heading line", "{`\n# Fake\n`}\n", "{`\n    # Fake\n`}\n"],
  [
    "a template literal with a fence line",
    "{`\n~~~\n`}\n\n# Real\n",
    "{`\n    ~~~\n`}\n\n# Real\n",
  ],
  ["a template literal that ends the file", "{`\n# Fake`}", "{`\n    # Fake`}"],
  [
    "a heading line in an attribute",
    "<Card title={`\n# Fake\n`} />\n",
    "<Card title={`\n    # Fake\n`} />\n",
  ],
  [
    "a heading line in the closing part of a tag",
    "<A>\n\nText.\n\n</A\n>\n",
    "<A>\n\nText.\n\n</A\n>\n",
  ],
  ["a line of code that is no heading", "{`\nplain\n`}\n", "{`\nplain\n`}\n"],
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
