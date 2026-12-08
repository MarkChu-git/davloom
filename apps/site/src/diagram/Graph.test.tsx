import { cleanup, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ARCHITECTURE_DOT } from "./fixtures";
import { Graph, MIN_WIDTH } from "./Graph";

afterEach(cleanup);

const need = <T,>(value: T | null | undefined, what = "value"): T => {
  if (value === null || value === undefined) throw new Error(`missing ${what}`);
  return value;
};

const svgOf = (container: HTMLElement): SVGSVGElement =>
  need(container.querySelector("svg"), "svg");

const classesOf = (element: Element): string[] => (element.getAttribute("class") ?? "").split(" ");

const markerOf = (line: Element): string => need(line.getAttribute("marker-end")).slice(5, -1);

const idsOf = (svg: SVGSVGElement): string[] =>
  [...svg.querySelectorAll("marker, title, desc")].map((element) => element.id);

const widthOf = (svg: SVGSVGElement): number =>
  Number(need(svg.getAttribute("viewBox")).split(" ")[2]);

const PAIR = (
  <>
    <Graph source="digraph { a -> b }" />
    <Graph source="digraph { a -> b }" />
  </>
);

describe("a diagram", () => {
  it("is drawn as an inline SVG while rendering, with no effect to wait for", () => {
    const html = renderToString(<Graph source={ARCHITECTURE_DOT} />);
    expect(html).toContain("<svg");
    expect(html).toContain("Davloom architecture");
    expect(html).toContain("WebDAV + Basic (API Key)");
    expect(html).not.toContain("<script");
  });

  it("has a viewBox that is its natural size, and scales down to the width of the page", () => {
    const svg = svgOf(render(<Graph source="digraph { a -> b }" />).container);
    const [x, y, width, height] = need(svg.getAttribute("viewBox")).split(" ").map(Number);
    expect([x, y]).toEqual([0, 0]);
    expect(width).toBeGreaterThan(0);
    expect(height).toBeGreaterThan(0);
    expect(svg.style.maxWidth).toBe(`${Math.round(need(width))}px`);
    expect(svg.hasAttribute("width")).toBe(false);
    expect(svg.hasAttribute("height")).toBe(false);
  });

  it("never shrinks below its natural width, up to the cap, so a phone scrolls it sideways", () => {
    const small = svgOf(render(<Graph source="digraph { a -> b }" />).container);
    expect(widthOf(small)).toBeLessThan(MIN_WIDTH);
    expect(small.style.minWidth).toBe(`${Math.round(widthOf(small))}px`);
    cleanup();

    const wide = svgOf(render(<Graph source={ARCHITECTURE_DOT} />).container);
    expect(widthOf(wide)).toBeGreaterThan(MIN_WIDTH);
    expect(wide.style.minWidth).toBe(`${MIN_WIDTH}px`);
  });

  it("sits in a figure that a keyboard can reach, as it is a region that scrolls", () => {
    const { container } = render(<Graph source="digraph { a -> b }" />);
    const figure = container.querySelector("figure");
    expect(figure).not.toBeNull();
    expect(figure?.getAttribute("tabindex")).toBe("0");
    expect(container.querySelector("div")).toBeNull();
  });

  describe("names itself for assistive technology", () => {
    it.each([
      ["the label of the graph first", 'digraph { label="From graph" }', "From prop", "From graph"],
      ["the label of the props next", "digraph { a }", "From prop", "From prop"],
      ["Diagram when there is nothing else", "digraph { a }", undefined, "Diagram"],
    ])("by %s", (_name, source, label, name) => {
      const { container } = render(
        <Graph source={source} {...(label === undefined ? {} : { label })} />,
      );
      expect(screen.getByRole("img", { name })).toBe(svgOf(container));
      expect(container.querySelector("title")?.textContent).toBe(name);
      expect(screen.getByRole("figure", { name })).toBeDefined();
    });

    it("and describes what the lines connect", () => {
      const { container } = render(
        <Graph source={'digraph { a [label="Alpha\\nOne"]; a -> b [label="goes to"]; c }'} />,
      );
      const svg = svgOf(container);
      const description = container.querySelector(`#${svg.getAttribute("aria-describedby")}`);
      expect(description?.textContent).toBe(
        "Nodes: Alpha One; b; c. Connections: Alpha One to b (goes to).",
      );
    });
  });

  describe("draws its parts", () => {
    it.each([
      ["box", "rect"],
      ["ellipse", "ellipse"],
      ["diamond", "polygon"],
      ["cylinder", "path"],
      ["plaintext", "rect"],
    ])("a node of shape %s as %s, with its text", (shape, element) => {
      const { container } = render(
        <Graph source={`digraph { a [shape=${shape}, label="One\\nTwo"] }`} />,
      );
      const g = need(container.querySelector("svg g"));
      expect(g.querySelector(element)).not.toBeNull();
      expect([...g.querySelectorAll("tspan")].map((line) => line.textContent)).toEqual([
        "One",
        "Two",
      ]);
      expect(g.querySelector("text")?.getAttribute("text-anchor")).toBe("middle");
    });

    it("a plain text node with no outline, unless it is filled", () => {
      const { container } = render(
        <Graph source="digraph { a [shape=plaintext]; b [shape=plaintext, style=filled]; c [shape=box] }" />,
      );
      const [plain, filled, box] = [...container.querySelectorAll("rect")].map(classesOf);
      expect(plain).not.toEqual(filled);
      expect(plain).not.toEqual(box);
      // A filled one is drawn as a box is, with its outline and its tint.
      expect(need(filled)).not.toEqual(box);
      expect(need(filled)).toHaveLength(need(box).length);
    });

    it("an edge with a dashed line only where it is dashed", () => {
      const { container } = render(
        <Graph source="digraph { a -> b [style=dashed]; a -> c; c [style=dashed] }" />,
      );
      const [dashed, solid] = [...container.querySelectorAll("svg > g > path")].map(classesOf);
      expect(dashed).toHaveLength(need(solid).length + 1);
      expect(need(solid).every((name) => need(dashed).includes(name))).toBe(true);
      const [a, , c] = [...container.querySelectorAll("svg > g > rect")].map(classesOf);
      expect(c).toHaveLength(need(a).length + 1);
      expect(need(a).every((name) => need(c).includes(name))).toBe(true);
    });

    it("an edge label next to its line", () => {
      const { container } = render(
        <Graph source={'digraph { a -> b [label="first\\nsecond"] }'} />,
      );
      const label = [...container.querySelectorAll("svg > g > text")].find((text) =>
        text.textContent?.includes("first"),
      );
      expect([...need(label).querySelectorAll("tspan")].map((line) => line.textContent)).toEqual([
        "first",
        "second",
      ]);
    });

    it("a cluster as a box with a title, before the lines and nodes in it", () => {
      const { container } = render(
        <Graph source={'digraph { subgraph cluster_a { label="Group"; a } }'} />,
      );
      const first = need(container.querySelector("svg > defs ~ g"));
      expect(first.querySelector("rect")).not.toBeNull();
      expect(first.textContent).toBe("Group");
      expect(first.querySelector("text")?.getAttribute("text-anchor")).toBe("start");
      expect(first.nextElementSibling?.textContent).toBe("a");
    });

    it("a cluster with no title as a box alone", () => {
      const { container } = render(<Graph source="digraph { subgraph cluster_a { a } }" />);
      expect(need(container.querySelector("svg > defs ~ g")).querySelector("text")).toBeNull();
    });

    it("an arrowhead on each edge of a directed graph, and none in a graph that is not directed", () => {
      const directed = render(<Graph source="digraph { a -> b }" />).container;
      expect(directed.querySelector("svg > g > path")?.getAttribute("marker-end")).toMatch(
        /^url\(#dg[\w-]+-plain\)$/,
      );
      cleanup();
      const plain = render(<Graph source="graph { a -- b }" />).container;
      expect(plain.querySelector("svg > g > path")?.hasAttribute("marker-end")).toBe(false);
    });

    it("lines in the color of their tone, with an arrowhead of that color", () => {
      const { container } = render(
        <Graph source="digraph { a -> b [color=accent]; a -> c [color=danger]; a -> d }" />,
      );
      const lines = [...container.querySelectorAll("svg > g > path")];
      expect(lines.map((line) => markerOf(line).split("-").at(-1))).toEqual([
        "accent",
        "danger",
        "plain",
      ]);
      expect(container.querySelectorAll("marker")).toHaveLength(6);
      for (const line of lines) {
        expect(container.querySelector(`#${markerOf(line)}`)?.tagName).toBe("marker");
      }
      // The arrowhead of a tone is drawn in a style of its own.
      const heads = [...container.querySelectorAll("marker path")].map((head) =>
        head.getAttribute("class"),
      );
      expect(new Set(heads).size).toBe(6);
    });

    it("a filled node in the tint of its tone", () => {
      const { container } = render(
        <Graph source="digraph { a [style=filled, color=success]; b [style=filled]; c [color=warning]; d }" />,
      );
      const looks = [...container.querySelectorAll("svg > g rect")].map((rect) =>
        rect.getAttribute("class"),
      );
      expect(looks).toHaveLength(4);
      expect(new Set(looks).size).toBe(4);
    });
  });

  describe("links", () => {
    it("makes a link of a node with a URL, and sets rel and target only for another site", () => {
      render(
        <Graph
          source={
            'digraph { a [URL="/docs/a"]; b [URL="https://example.dev/b"]; c [URL="mailto:x@example.dev"]; d [URL="//example.dev/d"]; e [URL="#top"]; f }'
          }
        />,
      );
      const links = screen.getAllByRole("link");
      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        "/docs/a",
        "https://example.dev/b",
        "mailto:x@example.dev",
        "//example.dev/d",
        "#top",
      ]);
      expect(links.map((link) => link.getAttribute("target"))).toEqual([
        null,
        "_blank",
        "_blank",
        "_blank",
        null,
      ]);
      expect(links.map((link) => link.getAttribute("rel"))).toEqual([
        null,
        "noopener noreferrer",
        "noopener noreferrer",
        "noopener noreferrer",
        null,
      ]);
      expect(within(need(links[0])).getByText("a")).toBeDefined();
    });

    it("is a group rather than an image when it has links, so that they stay reachable", () => {
      const { container } = render(
        <Graph source={'digraph { label="With links"; a [URL="/x"] }'} />,
      );
      expect(svgOf(container).getAttribute("role")).toBe("group");
      expect(screen.getByRole("group", { name: "With links" })).toBe(svgOf(container));
      cleanup();
      expect(svgOf(render(<Graph source="digraph { a }" />).container).getAttribute("role")).toBe(
        "img",
      );
    });
  });

  describe("two on one page", () => {
    it("give their markers ids that differ, and each line points to a marker of its own diagram", () => {
      const { container } = render(PAIR);
      const [first, second] = [...container.querySelectorAll("svg")];
      const all = [...idsOf(need(first)), ...idsOf(need(second))];
      expect(all.length).toBeGreaterThanOrEqual(16);
      expect(new Set(all).size).toBe(all.length);
      for (const id of all) expect(id).toMatch(/^dg[A-Za-z0-9_-]+$/);
      for (const svg of [need(first), need(second)]) {
        const line = need(svg.querySelector("svg > g > path"));
        expect(svg.querySelector(`#${markerOf(line)}`)?.tagName).toBe("marker");
        expect(svg.getAttribute("aria-labelledby")).toBe(svg.querySelector("title")?.id);
      }
    });

    it("also differ in the HTML of the server", () => {
      const ids = [...renderToString(PAIR).matchAll(/<marker id="([^"]+)"/g)].map(
        (match) => match[1],
      );
      expect(ids).toHaveLength(12);
      expect(new Set(ids).size).toBe(12);
    });
  });

  describe("with a mistake", () => {
    const source = "digraph {\n  a -> b [shape=hexagon]\n  b [shape=hexagon]\n}";

    it("shows the mistake and the source in a block that says so, and no diagram", () => {
      const { container } = render(<Graph source={source} />);
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("This diagram could not be drawn.");
      expect(alert.textContent).toContain("Line 3, column 12: Unsupported shape 'hexagon'");
      expect(alert.querySelector("pre")?.textContent).toBe(source);
      expect(container.querySelector("svg")).toBeNull();
    });

    it("writes nothing to the console", () => {
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
        vi.spyOn(console, method).mockImplementation(() => undefined),
      );
      render(<Graph source={source} />);
      render(<Graph source="digraph { a -> b }" />);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
      vi.restoreAllMocks();
    });

    it("is in the HTML of the server as well", () => {
      expect(renderToString(<Graph source="not dot" />)).toContain('role="alert"');
    });

    it("is drawn again when the source is corrected", () => {
      const { rerender } = render(<Graph source="digraph {" />);
      expect(screen.queryByRole("alert")).not.toBeNull();
      rerender(<Graph source="digraph { a }" />);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByRole("img")).not.toBeNull();
    });
  });
});
