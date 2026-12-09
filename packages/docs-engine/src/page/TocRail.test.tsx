import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TocRail, currentIndex, treeOf } from "./TocRail";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("currentIndex", () => {
  it.each([
    [[], 81, null],
    [[200, 400], 81, 0],
    [[-300, 20, 400], 81, 1],
    [[-300, -20, -5], 81, 2],
    [[81, 200], 81, 0],
    [[82, 200], 81, 0],
  ])("tops %j at line %d is %s", (tops, line, expected) => {
    expect(currentIndex(tops, line)).toBe(expected);
  });
});

describe("treeOf", () => {
  it.each([
    [[], []],
    [[{ id: "t", label: "T", level: 1 }], []],
    [
      [
        { id: "a", label: "A", level: 2 },
        { id: "b", label: "B", level: 2 },
      ],
      [
        { label: "A", value: "a", href: "#a" },
        { label: "B", value: "b", href: "#b" },
      ],
    ],
    [
      [
        { id: "a", label: "A", level: 2 },
        { id: "a1", label: "A1", level: 3 },
        { id: "a2", label: "A2", level: 4 },
        { id: "b", label: "B", level: 2 },
      ],
      [
        {
          label: "A",
          value: "a",
          href: "#a",
          children: [
            { label: "A1", value: "a1", href: "#a1" },
            { label: "A2", value: "a2", href: "#a2" },
          ],
        },
        { label: "B", value: "b", href: "#b" },
      ],
    ],
    // A lesser heading before any section stands as a section of its own.
    [[{ id: "x", label: "X", level: 3 }], [{ label: "X", value: "x", href: "#x" }]],
  ])("%j is %j", (items, tree) => {
    expect(treeOf(items)).toEqual(tree);
  });
});

const ITEMS = [
  { id: "intro", label: "Intro", level: 1 },
  { id: "one", label: "One", level: 2 },
  { id: "two", label: "Two", level: 3 },
  { id: "three", label: "Three", level: 2 },
];

/** Headings in the page whose tops are the given distances from the top of the window. */
const place = (tops: Record<string, number>) => {
  for (const [id, top] of Object.entries(tops)) {
    const el = document.createElement("h2");
    el.id = id;
    document.body.append(el);
    vi.spyOn(el, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ y: top }));
  }
};

describe("TocRail", () => {
  it("hands the tree below the title, the heading the reader is at and its name to the host's drawing", () => {
    place({ one: -500, two: 40, three: 600 });
    const seen: unknown[] = [];
    render(
      <TocRail
        items={ITEMS}
        offset={80}
        label="On this page"
        renderTree={(tree) => {
          seen.push(tree);
          return <p>{tree.value}</p>;
        }}
      />,
    );
    expect(screen.getByText("two")).toBeTruthy();
    expect(seen.at(-1)).toEqual({
      items: treeOf(ITEMS),
      value: "two",
      label: "On this page",
    });
  });

  it("has no heading at which the reader is when the page has no headings below its title", () => {
    const seen: unknown[] = [];
    render(
      <TocRail
        items={ITEMS.slice(0, 1)}
        offset={80}
        label="On this page"
        renderTree={(tree) => {
          seen.push(tree);
          return null;
        }}
      />,
    );
    expect(seen.at(-1)).toEqual({ items: [], value: undefined, label: "On this page" });
  });
});
