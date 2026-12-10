import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsNavigationProvider } from "../chrome/host";
import { DocsEngineProvider } from "../i18n/context";
import { en, zhCN } from "../i18n/messages";
import { tinyContent, tinyNav } from "../site/fixture";
import { buildDocsGraph, type DocsGraph } from "./graph";
import { DocsGraphView, loadGraphChart } from "./GraphView";

// The frame of the map: a sentence in the page's HTML, the chart once the browser has its code, and
// a sentence again when the code cannot be fetched.

afterEach(cleanup);

const GRAPH = buildDocsGraph(tinyNav, tinyContent.sourceOf, "en");

const Stand = ({ graph }: { graph: DocsGraph }) => <p>{`a map of ${graph.nodes.length} pages`}</p>;

describe("DocsGraphView", () => {
  it.each([
    ["en", en],
    ["zh-CN", zhCN],
  ] as const)("holds a sentence in the page's HTML in %s, and no chart", (locale, words) => {
    const html = renderToString(
      <DocsEngineProvider locale={locale}>
        <DocsGraphView graph={GRAPH} chart={() => Stand} />
      </DocsEngineProvider>,
    );
    expect(html).toContain(words["graph.loading"]);
    expect(html).not.toContain("a map of");
    expect(html).toContain("data-docs-graph");
  });

  it("draws the chart in the browser", () => {
    render(<DocsGraphView graph={GRAPH} chart={() => Stand} />);
    expect(screen.getByText("a map of 5 pages")).toBeDefined();
  });

  it("says the map could not be loaded when its code cannot be fetched", async () => {
    const Broken = loadGraphChart(() => Promise.reject(new Error("Failed to fetch")));
    render(<DocsGraphView graph={GRAPH} chart={Broken} />);
    expect(screen.getByText(en["graph.loading"])).toBeDefined();
    expect(await screen.findByText(en["graph.failed"])).toBeDefined();
  });

  it("tries the code again on the next map that mounts, after it could not be fetched", async () => {
    const load = vi
      .fn<() => Promise<{ default: typeof Stand }>>()
      .mockRejectedValueOnce(new Error("Failed to fetch"))
      .mockResolvedValue({ default: Stand });
    const chart = loadGraphChart(load);
    const first = render(<DocsGraphView graph={GRAPH} chart={chart} />);
    expect(await screen.findByText(en["graph.failed"])).toBeDefined();
    // The same map, drawn again while it stays on the page, keeps what it has.
    first.rerender(<DocsGraphView graph={GRAPH} chart={chart} />);
    expect(screen.getByText(en["graph.failed"])).toBeDefined();
    first.unmount();
    render(<DocsGraphView graph={GRAPH} chart={chart} />);
    expect(await screen.findByText("a map of 5 pages")).toBeDefined();
    expect(load).toHaveBeenCalledTimes(2);
    // Once loaded, the code is kept: a third map does not fetch it again.
    cleanup();
    render(<DocsGraphView graph={GRAPH} chart={chart} />);
    expect(screen.getByText("a map of 5 pages")).toBeDefined();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("loads the chart that is given to it", async () => {
    const Loaded = loadGraphChart(() => Promise.resolve({ default: Stand }));
    render(<DocsGraphView graph={GRAPH} chart={Loaded} />);
    expect(await screen.findByText("a map of 5 pages")).toBeDefined();
  });

  it("loads TanStack Charts' map by default", async () => {
    render(
      <DocsNavigationProvider navigate={vi.fn()}>
        <DocsGraphView graph={GRAPH} />
      </DocsNavigationProvider>,
    );
    expect(
      await screen.findByRole("img", { name: en["graph.chart"] }, { timeout: 10_000 }),
    ).toBeDefined();
  });
});
