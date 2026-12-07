import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TocRail, currentIndex, treeOf } from "./TocRail";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
    let el = document.getElementById(id);
    if (el === null) {
      el = document.createElement("h2");
      el.id = id;
      document.body.append(el);
    }
    vi.spyOn(el, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ y: top }));
  }
};

const current = () =>
  screen
    .getAllByRole("link")
    .filter((a) => a.getAttribute("aria-current") === "true")
    .map((a) => a.textContent);

const opened = (name: string) =>
  screen.getByRole("link", { name, hidden: true }).getAttribute("aria-expanded");

describe("TocRail", () => {
  it("is a named landmark of links to the headings below the title, branching from their section", () => {
    place({ one: 10, two: 400, three: 800 });
    render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    expect(screen.getByRole("navigation", { name: "On this page" })).toBeTruthy();
    expect(
      screen
        .getAllByRole("link", { hidden: true })
        .map((a) => [a.textContent, a.getAttribute("href")]),
    ).toEqual([
      ["One", "#one"],
      ["Two", "#two"],
      ["Three", "#three"],
    ]);
    expect(opened("One")).toBe("true");
    expect(
      screen.getByRole("link", { name: "Three", hidden: true }).hasAttribute("aria-expanded"),
    ).toBe(false);
  });

  it("marks the heading the reader is in, and follows a scroll and a resize", () => {
    place({ one: -500, two: 40, three: 600 });
    render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    expect(current()).toEqual(["Two"]);
    expect(opened("One")).toBe("true");
    place({ one: -900, two: -400, three: 30 });
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(current()).toEqual(["Three"]);
    expect(opened("One")).toBe("false");
    place({ one: 20, two: 300, three: 600 });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(current()).toEqual(["One"]);
    expect(opened("One")).toBe("true");
  });

  it("opens and closes a section by its heading, whatever the page is at", () => {
    place({ one: 10, two: 400, three: 800 });
    render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    fireEvent.click(screen.getByRole("link", { name: "One", hidden: true }));
    expect(opened("One")).toBe("false");
    fireEvent.click(screen.getByRole("link", { name: "One", hidden: true }));
    expect(opened("One")).toBe("true");
    fireEvent.click(screen.getByRole("link", { name: "Three", hidden: true }));
    expect(opened("One")).toBe("true");
  });

  it("reaches a heading where its own scroll margin lands it, not at the offset", () => {
    place({ one: -900, two: 100, three: 600 });
    for (const id of ["one", "two", "three"])
      document.getElementById(id)?.style.setProperty("scroll-margin-top", "160px");
    render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    // 100px below the top is above 160px: two has been reached, three has not.
    expect(current()).toEqual(["Two"]);
  });

  it("adds the scroll padding of the page to the margin of a heading", () => {
    place({ one: -900, two: 100, three: 150 });
    for (const id of ["one", "two", "three"])
      document.getElementById(id)?.style.setProperty("scroll-margin-top", "40px");
    document.documentElement.style.setProperty("scroll-padding-top", "120px");
    render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    // 40 + 120 = 160: three, at 150, has been reached.
    expect(current()).toEqual(["Three"]);
    document.documentElement.style.removeProperty("scroll-padding-top");
  });

  it("marks the last heading at the end of the page, though it never reaches the line", () => {
    place({ one: -900, two: -400, three: 300 });
    vi.stubGlobal("scrollY", 2000);
    vi.stubGlobal("innerHeight", 800);
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(2800);
    render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    expect(current()).toEqual(["Three"]);
  });

  it("treats a heading missing from the page as at the top", () => {
    place({ one: 500 });
    render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    expect(current()).toEqual(["Three"]);
  });

  it("lists nothing, and marks nothing, for a page with no headings", () => {
    render(<TocRail items={ITEMS.slice(0, 1)} offset={80} label="On this page" />);
    expect(screen.queryAllByRole("link", { hidden: true })).toHaveLength(0);
  });

  it("draws at once for a reader who asks for less motion", () => {
    place({ one: 10, two: 400, three: 800 });
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    expect(screen.getByRole("navigation").style.getPropertyValue("--bm-draw")).toBe("1ms");
  });

  it("removes its listeners when it goes", () => {
    place({ one: 10, two: 400, three: 800 });
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<TocRail items={ITEMS} offset={80} label="On this page" />);
    unmount();
    expect(remove.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(["scroll", "resize"]),
    );
  });
});
