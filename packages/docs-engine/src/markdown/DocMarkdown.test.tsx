import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { calloutKindOf } from "./Callout";
import * as fc from "fast-check";
import { shownHeadings } from "../page/DocPage";
import { sectionTexts } from "../search/search";
import { withFrontmatter } from "./frontmatter";
import { headingsOf } from "./headings";
import { DocMarkdown } from "./DocMarkdown";
import { loadMath } from "./math";
import { PageHeadings, PageLinks } from "./pageContext";
import { stepHeadings } from "./stepHeadings";

afterEach(cleanup);

const blocked = () => {
  throw new Error("blocked");
};
beforeEach(() => localStorage.clear());

const show = (
  source: string,
  locale: "en" | "zh-CN" = "en",
  headings = [] as { id: string; text: string; level: number }[],
) =>
  render(
    <DocsEngineProvider locale={locale}>
      <PageHeadings value={headings}>
        <DocMarkdown source={source} />
      </PageHeadings>
    </DocsEngineProvider>,
  );

describe("a page with Markdown only", () => {
  it("renders headings, text and code as before", () => {
    show("# Title\n\nSome *text*.\n\n```bash\necho hi\n```");
    expect(screen.getByRole("heading", { name: "Title" })).toBeTruthy();
    expect(document.querySelector("pre")?.textContent).toContain("echo hi");
  });

  it("keeps a fence the preparation could not take, such as one in a quote", () => {
    show("> ```bash\n> echo quoted\n> ```");
    expect(document.querySelector("pre")?.textContent).toContain("echo quoted");
  });
});

describe("a bare address or email in the text", () => {
  it("becomes a link, as GitHub-Flavored Markdown has it", () => {
    show("Read https://example.com/docs, or write to help@example.com.");
    expect(
      screen.getByRole("link", { name: "https://example.com/docs" }).getAttribute("href"),
    ).toBe("https://example.com/docs");
    expect(screen.getByRole("link", { name: "help@example.com" }).getAttribute("href")).toBe(
      "mailto:help@example.com",
    );
  });

  it("stays text in code", () => {
    show("Run `curl https://example.com` here.\n\n```bash\ncurl https://example.com\n```");
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("callouts", () => {
  it("leaves a container named as an object's own property as a plain container", () => {
    show(":::constructor\ntext\n:::\n\n:::toString\nmore\n:::");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["note", "Note"],
    ["info", "Info"],
    ["tip", "Tip"],
    ["important", "Important"],
    ["warning", "Warning"],
    ["danger", "Danger"],
    ["success", "Success"],
  ])("draws %s with the title %s", (name, title) => {
    show(`:::${name}\nBody **text**\n:::`);
    expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText("text").tagName).toBe("STRONG");
  });

  it("takes a title from the page and a GitHub alert as the same thing", () => {
    show(':::warning{title="Mind the gap"}\nx\n:::\n\n> [!CAUTION]\n> Careful');
    expect(screen.getByText("Mind the gap")).toBeTruthy();
    expect(screen.getByText("Danger")).toBeTruthy();
    expect(screen.getByText("Careful")).toBeTruthy();
  });

  it("says its title in the language of the page", () => {
    show(":::tip\nx\n:::", "zh-CN");
    expect(screen.getByText("提示")).toBeTruthy();
  });
});

describe("cards", () => {
  it("makes a link of each card that has one, and a plain card of one that has none", () => {
    show(":::cards\n- [Quickstart](/docs/quickstart) — Deploy in *minutes*\n- [Plain card]\n:::");
    const link = screen.getByRole("link", { name: "Quickstart" });
    expect(link.getAttribute("href")).toBe("/docs/quickstart");
    expect(screen.getByText("minutes").tagName).toBe("EM");
    expect(screen.getByText("[Plain card]")).toBeTruthy();
  });

  it("makes a card with no description", () => {
    show(":::cards\n- [Only a title](/x)\n:::");
    expect(screen.getByRole("link", { name: "Only a title" })).toBeTruthy();
  });
});

describe("tabs", () => {
  const source =
    ':::tabs{group=os}\n:::tab{title="macOS"}\nmac text\n:::\n:::tab{title="Linux"}\nlinux text\n:::\n:::';

  it("shows the first tab and switches to another", () => {
    show(source);
    expect(screen.getByText("mac text")).toBeTruthy();
    expect(screen.queryByText("linux text")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Linux" }));
    expect(screen.getByText("linux text")).toBeTruthy();
    expect(screen.queryByText("mac text")).toBeNull();
  });

  it("keeps the choice for the next set of tabs of the group", () => {
    const first = show(source);
    fireEvent.click(screen.getByRole("tab", { name: "Linux" }));
    first.unmount();
    show(source);
    expect(screen.getByText("linux text")).toBeTruthy();
    expect(localStorage.getItem("davloom.tabs.os")).toBe("Linux");
  });

  it("opens two sets of one group on the same tab at once", () => {
    show(`${source}\n\n${source}`);
    fireEvent.click(screen.getAllByRole("tab", { name: "Linux" }).at(0) ?? document.body);
    expect(screen.getAllByText("linux text")).toHaveLength(2);
  });

  it("ignores a stored choice that names no tab", () => {
    localStorage.setItem("davloom.tabs.os", "Plan 9");
    show(source);
    expect(screen.getByText("mac text")).toBeTruthy();
  });

  it("still works when the browser keeps no storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    show(source);
    fireEvent.click(screen.getByRole("tab", { name: "Linux" }));
    expect(screen.getByText("linux text")).toBeTruthy();
    vi.restoreAllMocks();
  });

  it("keeps the choice when the browser reads storage but cannot write to it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    show(source);
    fireEvent.click(screen.getByRole("tab", { name: "Linux" }));
    expect(screen.getByText("linux text")).toBeTruthy();
    expect(screen.queryByText("mac text")).toBeNull();
    vi.restoreAllMocks();
    // Storage works again: the next choice is stored, and the page's own choice is forgotten.
    fireEvent.click(screen.getByRole("tab", { name: "macOS" }));
    expect(localStorage.getItem("davloom.tabs.os")).toBe("macOS");
  });

  it("follows a change made in another window", () => {
    show(source);
    localStorage.setItem("davloom.tabs.os", "Linux");
    fireEvent(window, new StorageEvent("storage", { key: "davloom.tabs.os" }));
    expect(screen.getByText("linux text")).toBeTruthy();
    fireEvent(window, new StorageEvent("storage", { key: "other" }));
  });

  it("is the first tab in the page the server writes, which knows no choice", () => {
    localStorage.setItem("davloom.tabs.os", "Linux");
    const html = renderToString(
      <DocsEngineProvider locale="en">
        <DocMarkdown source={source} />
      </DocsEngineProvider>,
    );
    expect(html).toContain("mac text");
    expect(html).not.toContain("linux text");
  });

  it("names the tabs of a set that gives no titles, and groups it by them", () => {
    show(":::tabs\n:::tab\none\n:::\n:::tab\ntwo\n:::\n:::");
    expect(screen.getByRole("tab", { name: "Tab 1" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Tab 2" })).toBeTruthy();
  });
});

describe("code", () => {
  it("shows a title, numbered lines and a marked line", () => {
    show('```ts title="a.ts" showLineNumbers {2}\nconst a = 1;\nconst b = 2;\n```');
    expect(screen.getByText(/a\.ts/)).toBeTruthy();
    expect(document.querySelectorAll("[data-line]")).toHaveLength(2);
  });

  it("draws a diff from the marker comments", () => {
    show("```ts\nold // [!code --]\nnew // [!code ++]\n```");
    expect(document.querySelector('[data-diff="removed"]')?.textContent).toContain("old");
    expect(document.querySelector('[data-diff="added"]')?.textContent).toContain("new");
  });

  it("puts consecutive blocks with a tab in tabs", () => {
    show('```bash tab="npm"\nnpm i a\n```\n\n```bash tab="bun"\nbun add a\n```');
    expect(document.querySelector("pre")?.textContent).toContain("npm i a");
    fireEvent.click(screen.getByRole("tab", { name: "bun" }));
    expect(document.querySelector("pre")?.textContent).toContain("bun add a");
  });

  it("shows an npm command in four package managers and remembers the pick", () => {
    show("```npm\nnpm install foo\n```");
    for (const manager of ["npm", "pnpm", "yarn", "bun"]) {
      expect(screen.getByRole("tab", { name: manager })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole("tab", { name: "bun" }));
    expect(document.querySelector("pre")?.textContent).toContain("bun add foo");
  });
});

describe("steps", () => {
  it("numbers the steps and keeps the text above them", () => {
    show(
      ":::steps\nBefore the steps.\n\n### Install\n\nRun it.\n\n```bash\nbun i\n```\n\n### Sign in\n\nOpen it.\n:::",
    );
    expect(screen.getByText("Before the steps.")).toBeTruthy();
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(
      within(items[0] ?? document.body).getByRole("heading", { name: /Install/ }),
    ).toBeTruthy();
    expect(items[0]?.querySelector("pre")?.textContent).toContain("bun i");
    expect(within(items[1] ?? document.body).getByText("Open it.")).toBeTruthy();
  });

  it.each([
    ["ends with [step]", "### Install [step]\n\nRun it.\n\n### Sign in [step]\n\nOpen it."],
    ["starts with a number", "### 1. Install\n\nRun it.\n\n### 2. Sign in\n\nOpen it."],
  ])("makes steps of headings whose text %s, as Fumadocs does", (_how, source) => {
    // `pageSourceFromDisk` turns a page's step headings into steps when the site is built.
    show(stepHeadings(`Before the steps.\n\n${source}\n\n## After`));
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0] ?? document.body).getByRole("heading").textContent).toMatch(
      /^.?Install$/,
    );
    expect(within(items[1] ?? document.body).getByText("Open it.")).toBeTruthy();
    // The heading after the steps is not in them, and no tag or number shows.
    expect(screen.getByRole("heading", { name: /After/ }).closest("li")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\[step\]|1\. Install/);
  });

  it("gives each heading the anchor the page's table of contents holds, in a step too", () => {
    // Five headings of the same words: each part of the page is rendered on its own, and still
    // each heading has the number the page gives it.
    show(
      "## 安装\n\n:::steps\n### 安装\n\n### 安装\n:::\n\n:::tip\n## 安装\n:::\n\n## 安装",
      "zh-CN",
    );
    const ids = screen.getAllByRole("heading").map((heading) => heading.id);
    expect(ids).toEqual(["安装", "安装-1", "安装-2", "安装-3", "安装-4"]);
    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual(
      Array.from({ length: 5 }, () => "安装"),
    );
  });

  it("works with no text above the steps", () => {
    show(":::steps\n### Only\n\nx\n:::");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("takes steps from headings of another level, keeping their level and the smaller headings in them", () => {
    show(":::steps\n## Install\n\n### On Linux\n\nRun it.\n\n## Sign in\n\nOpen it.\n:::");
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    const first = within(items[0] ?? document.body);
    expect(first.getByRole("heading", { level: 2, name: /Install/ })).toBeTruthy();
    expect(first.getByRole("heading", { level: 3, name: /On Linux/ })).toBeTruthy();
    expect(
      within(items[1] ?? document.body).getByRole("heading", { level: 2, name: /Sign in/ }),
    ).toBeTruthy();
  });
});

describe("accordions", () => {
  const items =
    ':::accordions\n:::accordion{title="First" open}\nfirst body\n:::\n:::accordion{title="Second"}\nsecond body\n:::\n:::';

  it("opens the ones marked open and toggles the others", () => {
    show(items);
    expect(screen.getByText("first body")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Second" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    expect(screen.getByRole("button", { name: "Second" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
  });

  it("holds one open at a time when asked", () => {
    show(items.replace(":::accordions", ":::accordions{type=single}"));
    fireEvent.click(screen.getByRole("button", { name: "Second" }));
    expect(screen.getByRole("button", { name: "First" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
  });

  it("makes a section of one accordion alone, with a title when it has none", () => {
    show(":::accordion\nalone\n:::");
    expect(screen.getByRole("button", { name: "Section 1" })).toBeTruthy();
  });
});

describe("a file tree", () => {
  it("draws folders and files", () => {
    show(":::files\n- src/\n  - index.ts\n  - util/\n    - `a.ts`\n- **README.md**\n- empty/\n:::");
    const lists = document.querySelectorAll("ul");
    expect(lists.length).toBeGreaterThan(1);
    expect(screen.getByText("index.ts")).toBeTruthy();
    expect(screen.getByText(/a\.ts/)).toBeTruthy();
    expect(screen.getByText("README.md")).toBeTruthy();
  });

  it("draws the same tree from a files fence that marks it out as `tree` prints it", () => {
    show("```files\nsrc/\n├── index.ts\n└── util\n    └── a.ts\nREADME.md\n```");
    const outer = document.querySelector("ul");
    expect(outer?.querySelectorAll(":scope > li")).toHaveLength(2);
    expect(document.querySelectorAll("ul").length).toBe(3);
    expect(screen.getByText("a.ts")).toBeTruthy();
    expect(screen.getByText("README.md")).toBeTruthy();
    // The box-drawing marks are how the tree was typed, not part of any name.
    expect(document.body.textContent).not.toMatch(/[├└│─]/u);
    expect(document.querySelector("pre")).toBeNull();
  });
});

describe("the table of contents of the page", () => {
  it("lists the headings below the title and links to each", () => {
    show(":::toc\n:::", "en", [
      { id: "page", text: "Page", level: 1 },
      { id: "one", text: "One", level: 2 },
      { id: "deep", text: "Deep", level: 3 },
    ]);
    expect(screen.getByRole("link", { name: "One" }).getAttribute("href")).toBe("#one");
    expect(screen.getByRole("link", { name: "Deep" }).getAttribute("href")).toBe("#deep");
    expect(screen.queryByRole("link", { name: "Page" })).toBeNull();
  });
});

describe("a container the engine has no component for", () => {
  it("shows what is in it", () => {
    show(":::mystery\nstill **here**\n:::");
    expect(screen.getByText("here").tagName).toBe("STRONG");
  });
});

describe("math", () => {
  beforeAll(loadMath);

  it("sets a formula between dollar signs with KaTeX, inline and as a block", () => {
    show("Inline $x^2$ and\n\n$$\n\\frac{a}{b}\n$$");
    expect(document.querySelectorAll(".katex")).toHaveLength(2);
    expect(document.querySelectorAll("math")).toHaveLength(2);
    expect(document.querySelectorAll(".katex-display")).toHaveLength(1);
    expect(document.querySelector('math[display="block"]')).not.toBeNull();
  });

  it("sets a math fence as a block, as Fumadocs does", () => {
    show("```math\n\\sum_{i=1}^n i\n```");
    expect(document.querySelectorAll(".katex-display")).toHaveLength(1);
    expect(document.querySelector("pre")).toBeNull();
  });

  it("shows a formula it cannot read instead of failing", () => {
    show("Broken $\\notacommand$ here");
    expect(document.querySelector("[mathcolor]")).not.toBeNull();
    expect(document.body.textContent).toContain("\\notacommand");
  });

  it("leaves a dollar sign that opens no formula", () => {
    show("It costs 5 dollars.");
    expect(document.querySelector("math")).toBeNull();
  });
});

describe("images", () => {
  it("opens a block image full size when it is clicked", () => {
    show("![A diagram](https://example.com/a.png)");
    const button = screen.getByRole("button", { name: "A diagram" });
    expect(button.querySelector("img")?.getAttribute("src")).toBe("https://example.com/a.png");
    fireEvent.click(button);
    expect(screen.getAllByRole("img", { name: "A diagram" }).length).toBeGreaterThan(0);
  });

  it("gives the image its description as its own, so every image has one", () => {
    show("![A diagram](https://example.com/a.png)");
    expect(document.querySelector("img")?.getAttribute("alt")).toBe("A diagram");
  });

  it("leaves an image inside a link as it is, so a click follows the link", () => {
    show("[![Deploy it](https://example.com/button.svg)](https://example.com/go)");
    expect(screen.queryByRole("button")).toBeNull();
    const link = screen.getByRole("link", { name: "Deploy it" });
    expect(link.getAttribute("href")).toBe("https://example.com/go");
    expect(link.querySelector("img")?.getAttribute("src")).toBe("https://example.com/button.svg");
    expect(link.querySelector("img")?.getAttribute("alt")).toBe("Deploy it");
  });
});

describe("headings", () => {
  it("has a link to itself, in the language of the page", () => {
    show("## A heading\n\n# Title", "zh-CN");
    expect(screen.getByRole("heading", { name: /A heading/ }).id).toBe("a-heading");
    expect(screen.getByRole("link", { name: "链接到本节" }).getAttribute("href")).toBe(
      "#a-heading",
    );
    expect(screen.getByRole("link", { name: "链接到本节" }).className).toContain(
      "davloom-heading-anchor",
    );
    // The title of the page has none.
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});

describe("diagrams", () => {
  it("draws a dot fence as an SVG, and shows what is wrong with one it cannot read", () => {
    show('```dot\ndigraph { a [label="Alpha"] a -> b }\n```');
    expect(document.querySelector("svg")?.textContent).toContain("Alpha");
    cleanup();
    show("```graphviz\nnot a graph\n```");
    expect(screen.getByRole("alert").textContent).toContain("could not be drawn");
  });
});

describe("a Markdown example", () => {
  const page = "```md example\n> [!TIP]\n> A tip.\n\n:::cards\n- [Go](go.md) — There.\n:::\n```";

  it("shows what the Markdown renders to, and its Markdown on the other tab", () => {
    show(page);
    expect(screen.getByRole("tab", { name: "Result" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("link", { name: /Go/ })).toBeTruthy();
    expect(document.querySelector("pre")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Markdown source" }));
    expect(document.querySelector("pre")?.textContent).toContain(":::cards");
    expect(screen.queryByRole("link", { name: /Go/ })).toBeNull();
  });

  it("names its tabs in the language of the page", () => {
    show(page, "zh-CN");
    expect(screen.getByRole("tab", { name: "效果" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Markdown 源码" })).toBeTruthy();
  });

  it("keeps the tab a reader chose for the next example", () => {
    show(`${page}\n\n${page}`);
    const [first] = screen.getAllByRole("tab", { name: "Markdown source" });
    if (first === undefined) throw new Error("no tab");
    fireEvent.click(first);
    for (const tab of screen.getAllByRole("tab", { name: "Markdown source" })) {
      expect(tab.getAttribute("aria-selected")).toBe("true");
    }
  });
});

describe("a Markdown example's preview", () => {
  const page = "```md example\n[Go](go.md)\n\n### Inside\n```\n\n## Outside";

  it("resolves its links as the page does, and shows them as written in the Markdown", () => {
    render(
      <DocsEngineProvider locale="en">
        <PageLinks value={(text) => text.replace("go.md", "/docs/go")}>
          <DocMarkdown source={page} />
        </PageLinks>
      </DocsEngineProvider>,
    );
    expect(screen.getByRole("link", { name: "Go" }).getAttribute("href")).toBe("/docs/go");
    fireEvent.click(screen.getByRole("tab", { name: "Markdown source" }));
    expect(document.querySelector("pre")?.textContent).toContain("[Go](go.md)");
  });

  it("draws its headings without an anchor of the page's", () => {
    show(page);
    const inside = screen.getByRole("heading", { name: "Inside" });
    expect(inside.id).toBe("");
    expect(inside.querySelector("a")).toBeNull();
    expect(screen.getByRole("heading", { name: /^Outside/ }).id).not.toBe("");
  });
});

describe("a frontmatter title with Markdown or MDX in it", () => {
  it("shows as it is written", () => {
    const { container } = render(
      <DocsEngineProvider locale="en">
        <DocMarkdown
          source={withFrontmatter(
            "---\ntitle: Using <Tabs>\ndescription: Pass {props} & *more*.\n---\nBody.",
          )}
        />
      </DocsEngineProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Using <Tabs>");
    expect(container.textContent).toContain("Pass {props} & *more*.");
  });

  it.each([
    "Configure `wrangler.toml`",
    "Read [the guide](guide.md) first",
    "Learn C#",
    "Issue #",
    "Stars *x* and _y_ and ~~z~~",
    "Using <Tabs> and {props}",
    "Tom & Jerry &amp; more",
    "Back \\ slash and \\[escaped\\]",
    "Costs $5 or $6",
    "Ends with [#x]",
    "Ends with [!toc]",
  ])("shows %j as its title, in the page, its outline and its anchor's text", (title) => {
    const description = `About ${title}.`;
    const page = withFrontmatter(
      `---\ntitle: '${title.replaceAll("'", "''")}'\ndescription: '${description}'\n---\nBody.`,
    );
    const { container } = render(
      <DocsEngineProvider locale="en">
        <DocMarkdown source={page} />
      </DocsEngineProvider>,
    );
    const [heading] = headingsOf(page);
    expect(heading?.text).toBe(title);
    expect(shownHeadings(page)[0]?.text).toBe(title);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(screen.getByRole("heading", { level: 1 }).id).toBe(heading?.id);
    expect(container.textContent).toContain(description);
    // The search finds the page by its description as written, escapes read.
    expect(sectionTexts(page)[1]?.text).toBe(`${description} Body.`);
  });
});

describe("the anchor of each heading", () => {
  it("is in the page what headingsOf gives the outline and the search, whatever the heading", () => {
    const text = fc.constantFrom(
      "Install",
      "安装",
      "a _b_ c",
      "*x*",
      "C#",
      "`code`",
      "[l](u)",
      "\\[l\\](u)",
      "x &quot; y",
      "a-_b_-c",
      "x.y:z",
    );
    const mark = fc.constantFrom(
      "",
      " [#x]",
      " [#a&quot;b]",
      " [#x&lt;y]",
      " [#*x*]",
      " [#~~x~~]",
      " [#$x$]",
      " [#a_b]",
      " [#-_a_-]",
      " [#安装-1]",
      " [!toc]",
      " \\[#x]",
    );
    const line = fc
      .tuple(
        fc.constantFrom("", " ", "   "),
        fc.integer({ min: 1, max: 4 }),
        text,
        mark,
        fc.constantFrom("", " ##", "#"),
      )
      .map(
        ([indent, level, words, marks, closing]) =>
          `${indent}${"#".repeat(level)} ${words}${marks}${closing}`,
      );
    const block = fc.oneof(
      line,
      line,
      fc.constant("```\n```js\n# fake\n```"),
      fc.constant("~~~\n## fake ~~~\n~~~"),
      fc.constant('```js title="a`b"\n# fake\n```'),
      fc.constant("Text with _x_."),
    );
    fc.assert(
      fc.property(fc.array(block, { minLength: 1, maxLength: 6 }), (blocks) => {
        cleanup();
        const markdown = blocks.join("\n\n");
        show(markdown);
        const ids = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) => h.id);
        expect(ids).toEqual(headingsOf(markdown).map((heading) => heading.id));
      }),
      { numRuns: 150 },
    );
  }, 60_000);
});

describe("calloutKindOf", () => {
  it.each([
    ["info", "info"],
    ["warning", "warning"],
    ["warn", "warning"],
    ["error", "danger"],
    ["idea", "tip"],
    ["toString", undefined],
    ["unknown", undefined],
  ])("reads %s as %s", (name, kind) => {
    expect(calloutKindOf(name)).toBe(kind);
  });

  it("draws a callout of each alias with its kind's label", () => {
    render(
      <DocsEngineProvider locale="en">
        <DocMarkdown source={":::warn[Back up first]\nBody.\n:::"} />
      </DocsEngineProvider>,
    );
    expect(screen.getByText("Back up first")).toBeTruthy();
  });
});
