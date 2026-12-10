import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsNavigationProvider } from "../chrome/host";
import { DocsEngineProvider } from "../i18n/context";
import { engineTranslator } from "../i18n/context";
import { tinyContent, tinyNav } from "../site/fixture";
import { buildDocsGraph } from "./graph";
import GraphChart, { radiusOf } from "./GraphChart";
import { layoutGraph } from "./layout";
import { NARROW_HEIGHT, NARROW_QUERY, WIDE_HEIGHT } from "./size";

// The map itself, drawn by TanStack Charts in happy-dom: a dot and a label for each page, a line for
// each link, the keyboard's way through the pages, and the page a pick opens.

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const GRAPH = buildDocsGraph(tinyNav, tinyContent.sourceOf, "en");

/** The window answers `NARROW_QUERY` with `narrow`, and tells whoever listens when it changes. */
const windowOf = (narrow: boolean) => {
  const listeners = new Set<() => void>();
  let matches = narrow;
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    if (query !== NARROW_QUERY) return matchMedia(query);
    const list = matchMedia(query);
    Object.defineProperty(list, "matches", { get: () => matches });
    list.addEventListener = (_type: string, listener: unknown) => {
      if (typeof listener === "function") listeners.add(() => listener());
    };
    list.removeEventListener = () => listeners.clear();
    return list;
  });
  return {
    resize: (next: boolean) => {
      matches = next;
      act(() => {
        for (const listener of listeners) listener();
      });
    },
    listeners,
  };
};

const draw = (locale = "en") => {
  const navigate = vi.fn();
  render(
    <DocsEngineProvider locale={locale}>
      <DocsNavigationProvider navigate={navigate}>
        <GraphChart graph={GRAPH} />
      </DocsNavigationProvider>
    </DocsEngineProvider>,
  );
  const t = engineTranslator(locale);
  const chart = screen.getByRole("img", { name: t("graph.chart") });
  return { navigate, chart, t, status: () => screen.getByRole("status").textContent };
};

/** The height the chart is drawn at: the last number of its view box. */
const heightOf = (chart: HTMLElement) => Number(chart.getAttribute("viewBox")?.split(" ")[3]);

/** The lines of the links, by the pages at their ends, with the color each is drawn in. */
const lines = (chart: HTMLElement) =>
  [...chart.querySelectorAll('line[data-ts-key^="links:"]')].map((line) => ({
    key: line.getAttribute("data-ts-key")?.split(":").at(-1),
    stroke: line.getAttribute("stroke"),
  }));

describe("the map", () => {
  it.each(["en", "zh-CN"])(
    "has a name and a description in %s, a dot and a label for each page, a line for each link",
    (locale) => {
      windowOf(false);
      const { chart, t, status } = draw(locale);
      expect(chart.tagName.toLowerCase()).toBe("svg");
      expect(chart.getAttribute("tabindex")).toBe("0");
      expect(chart.textContent).toContain(t("graph.chartHelp"));
      expect(chart.querySelectorAll('[data-ts-key^="pages:"]')).toHaveLength(GRAPH.nodes.length);
      const labels = [...chart.querySelectorAll('text[data-ts-key^="labels:"]')].map(
        (label) => label.textContent,
      );
      expect(labels).toEqual(GRAPH.nodes.map((node) => node.label));
      expect(lines(chart).map((line) => line.key)).toEqual(
        GRAPH.edges.map((edge) => `${edge.source}->${edge.target}`),
      );
      expect(heightOf(chart)).toBe(WIDE_HEIGHT);
      expect(status()).toBe(t("graph.hint"));
    },
  );

  it("walks the pages with the keyboard, lights the links of the one it is on and opens it with Enter", () => {
    windowOf(false);
    const { chart, navigate, t, status } = draw();
    fireEvent.focus(chart);
    const first = status();
    expect(first).not.toBe(t("graph.hint"));
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    fireEvent.keyDown(chart, { key: "Home" });
    expect(status()).toBe(first);
    // The status names the page and how many links go each way, so the reader knows what Enter opens.
    const node = GRAPH.nodes.find((candidate) => first?.startsWith(`${candidate.label}.`));
    if (node === undefined) throw new Error(`no page in "${first}"`);
    const out = GRAPH.edges.filter((edge) => edge.source === node.id).length;
    const into = GRAPH.edges.filter((edge) => edge.target === node.id).length;
    expect(first).toBe(t("graph.focused", { label: node.label, outgoing: out, incoming: into }));
    const lit = lines(chart).filter((line) => line.stroke?.includes("--color-accent"));
    expect(lit).toHaveLength(out + into);
    fireEvent.keyDown(chart, { key: "Enter" });
    expect(navigate).toHaveBeenCalledWith(node.href);
    fireEvent.blur(chart);
  });

  it("visits every page with the arrow keys, each once", () => {
    windowOf(false);
    const { chart, status } = draw();
    fireEvent.focus(chart);
    fireEvent.keyDown(chart, { key: "Home" });
    const seen = new Set<string | null>([status()]);
    for (let step = 1; step < GRAPH.nodes.length; step += 1) {
      fireEvent.keyDown(chart, { key: "ArrowRight" });
      seen.add(status());
    }
    expect(seen.size).toBe(GRAPH.nodes.length);
  });

  it("stands taller on a phone's width, and follows the window when it changes", () => {
    const window = windowOf(true);
    const { chart } = draw();
    expect(heightOf(chart)).toBe(NARROW_HEIGHT);
    window.resize(false);
    expect(heightOf(screen.getByRole("img", { name: engineTranslator("en")("graph.chart") }))).toBe(
      WIDE_HEIGHT,
    );
    cleanup();
    expect(window.listeners.size).toBe(0);
  });

  it("is drawn at the wide size on the server, where there is no window to measure", () => {
    const html = renderToString(
      <DocsEngineProvider locale="en">
        <DocsNavigationProvider navigate={() => undefined}>
          <GraphChart graph={GRAPH} />
        </DocsNavigationProvider>
      </DocsEngineProvider>,
    );
    expect(html).toContain(engineTranslator("en")("graph.chart"));
    expect(html).toContain(`${WIDE_HEIGHT}`);
  });

  it("opens nothing for a pick that lands on no page", () => {
    windowOf(false);
    const { chart, navigate } = draw();
    fireEvent.pointerDown(chart, { clientX: -500, clientY: -500 });
    fireEvent.click(chart, { clientX: -500, clientY: -500 });
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("radiusOf", () => {
  it("grows with the links a page has, up to eight", () => {
    const [node] = layoutGraph(GRAPH).nodes;
    if (node === undefined) throw new Error("no page");
    expect([0, 1, 8, 20].map((degree) => radiusOf({ ...node, degree }))).toEqual([
      5, 5.6, 9.8, 9.8,
    ]);
  });
});
