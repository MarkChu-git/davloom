import { describe, expect, it } from "vitest";
import { headingsOf } from "../markdown/headings";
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
  [
    "an indented code fence that is a component's first child, which stays a fence",
    "<Callout>\n  ```sh\n  # install\n  ```\n</Callout>\n\n## After\n",
    "<Callout>\n  ```sh\n  # install\n  ```\n</Callout>\n\n## After\n",
  ],
  [
    "a code fence of four spaces in a component whose text starts at the margin",
    "<Tab>\n    ```sh\n# comment\n    ```\n</Tab>\n",
    "<Tab>\n    ```sh\n    # comment\n    ```\n</Tab>\n",
  ],
];

// The headings a reader sees in the table of contents: code never yields one, wherever it sits.
const HEADINGS: readonly (readonly [string, string, string[]])[] = [
  [
    "an indented code fence as a component's first child",
    "<Callout>\n  ```sh\n  # install\n  ```\n</Callout>\n\n## After\n",
    ["After"],
  ],
  [
    "an indented code fence as a component's last child",
    "<Callout>\n  Text.\n\n  ```sh\n  # install\n  ```\n</Callout>\n\n## After\n",
    ["After"],
  ],
  [
    "a code fence in nested components",
    "<Tabs>\n  <Tab>\n    ```sh\n    # install\n    ```\n  </Tab>\n</Tabs>\n\n## After\n",
    ["After"],
  ],
  [
    "a code fence indented with a tab",
    "<Callout>\n\t```sh\n\t# install\n\t```\n</Callout>\n\n## After\n",
    ["After"],
  ],
  [
    "a component with a code fence in a list item",
    "- Step\n\n  <Callout>\n    ```sh\n    # install\n    ```\n  </Callout>\n\n## After\n",
    ["After"],
  ],
  [
    "a code fence of four spaces whose lines start at the margin",
    "<Tab>\n    ```sh\n# comment\n    ```\n</Tab>\n\n## After\n",
    ["After"],
  ],
  [
    "a code fence at the margin of a component",
    "<Tab>\n```sh\n# comment\n```\n</Tab>\n\n## After\n",
    ["After"],
  ],
  [
    "a heading in a component next to a code fence",
    "<Callout>\n\n## Inside\n\n  ```sh\n  # x\n  ```\n</Callout>\n",
    ["Inside"],
  ],
];

describe("markdownOfMdx", () => {
  it.each(CASES)("keeps the Markdown of %s", (_, source, markdown) => {
    expect(markdownOfMdx(source)).toBe(markdown);
  });

  it.each(HEADINGS)("finds only the real headings of %s", (_, source, texts) => {
    expect(headingsOf(markdownOfMdx(source)).map((heading) => heading.text)).toEqual(texts);
  });

  it.each([
    ["an unclosed component", "# Title\n\n<Callout>\n\nText.\n"],
    ["an expression that is no JavaScript", "# Title\n\n{1 +}\n"],
  ])("stops on %s, naming the file", (_, source) => {
    expect(() => markdownOfMdx(source, "content/page.mdx")).toThrow();
  });
});
