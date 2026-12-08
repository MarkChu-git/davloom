import { describe, expect, it } from "vitest";
import { parseCards, parseFiles, splitSteps } from "./structure";

describe("parseCards", () => {
  it.each([
    ["- [A](/a) — about a", [{ title: "A", href: "/a", description: "about a" }]],
    ["* [A](/a): about a", [{ title: "A", href: "/a", description: "about a" }]],
    ["+ [A](/a) - about a", [{ title: "A", href: "/a", description: "about a" }]],
    ["- [A](/a)", [{ title: "A", href: "/a", description: "" }]],
    ["- [A](/a) about a", [{ title: "A", href: "/a", description: "about a" }]],
    ["- [A](/a)\n  goes on\n  and on", [{ title: "A", href: "/a", description: "goes on and on" }]],
    ["- no link", [{ title: "no link", description: "" }]],
    ["stray\n\n- [A](/a)", [{ title: "A", href: "/a", description: "" }]],
    ["", []],
  ])("reads %j", (body, expected) => {
    expect(parseCards(body)).toEqual(expected);
  });
});

describe("parseFiles", () => {
  it("builds the tree from the indentation, whatever its width", () => {
    expect(parseFiles("- a/\n    - b.ts\n    - c/\n        - d.ts\n- e")).toEqual([
      {
        name: "a",
        isFolder: true,
        children: [
          { name: "b.ts", isFolder: false, children: [] },
          {
            name: "c",
            isFolder: true,
            children: [{ name: "d.ts", isFolder: false, children: [] }],
          },
        ],
      },
      { name: "e", isFolder: false, children: [] },
    ]);
  });

  it("makes a folder of a name with items under it, and drops marks around names", () => {
    expect(parseFiles("- **src**\n  - `a.ts`\ntext\n")).toEqual([
      { name: "src", isFolder: true, children: [{ name: "a.ts", isFolder: false, children: [] }] },
    ]);
  });
});

describe("splitSteps", () => {
  it("takes each ### heading as a step and the text before as the intro", () => {
    expect(splitSteps("Intro\n\n### One\n\ntext 1\n\n### Two ###\n\ntext 2\n")).toEqual({
      intro: "Intro",
      steps: [
        { title: "One", markdown: "text 1" },
        { title: "Two", markdown: "text 2" },
      ],
    });
  });

  it("has no steps without a heading", () => {
    expect(splitSteps("just text")).toEqual({ intro: "just text", steps: [] });
  });
});
