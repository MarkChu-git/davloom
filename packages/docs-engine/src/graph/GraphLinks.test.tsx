import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { en, zhCN } from "../i18n/messages";
import { tinyContent, tinyNav, type TinyLocale } from "../site/fixture";
import { buildDocsGraph } from "./graph";
import { DocsGraphIndex, DocsPageLinks } from "./GraphLinks";

// The links of the graph as lists: what a keyboard, a screen reader and a browser with no script
// get in place of the map.

afterEach(cleanup);

const graphIn = (locale: TinyLocale) => buildDocsGraph(tinyNav, tinyContent.sourceOf, locale);

const names = (list: HTMLElement) =>
  within(list)
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);

/** The list under a heading, found by the heading's name. */
const listUnder = (name: string) => screen.getByRole("list", { name });

describe("DocsPageLinks", () => {
  it.each([
    [
      "content/index.md",
      [
        ["InstallHow to install.", "/docs/install"],
        ["UsageHow to use.", "/docs/guide/usage"],
      ],
      [],
    ],
    [
      "docs/config.md",
      [],
      [
        ["InstallHow to install.", "/docs/install"],
        ["UsageHow to use.", "/docs/guide/usage"],
      ],
    ],
  ])("lists what %s links to and what links to it", (page, outgoing, incoming) => {
    render(<DocsPageLinks graph={graphIn("en")} page={page} graphHref="/docs/graph" />);
    const section = screen.getByRole("region", { name: en["graph.pageLinks"] });
    expect(within(section).getByRole("heading", { level: 2 }).textContent).toBe(
      en["graph.pageLinks"],
    );
    if (outgoing.length === 0) {
      expect(within(section).getByText(en["graph.outgoingNone"])).toBeDefined();
    } else {
      expect(names(listUnder(en["graph.outgoing"]))).toEqual(outgoing);
    }
    if (incoming.length === 0) {
      expect(within(section).getByText(en["graph.incomingNone"])).toBeDefined();
    } else {
      expect(names(listUnder(en["graph.incoming"]))).toEqual(incoming);
    }
    expect(
      within(section).getByRole("link", { name: en["graph.seeAll"] }).getAttribute("href"),
    ).toBe("/docs/graph");
  });

  it("says a page with no links has none either way, and has no map link without a map", () => {
    render(<DocsPageLinks graph={graphIn("en")} page="content/faq.md" />);
    expect(screen.getByText(en["graph.outgoingNone"])).toBeDefined();
    expect(screen.getByText(en["graph.incomingNone"])).toBeDefined();
    expect(screen.queryByRole("link", { name: en["graph.seeAll"] })).toBeNull();
  });

  it("speaks the reader's language, with the pages' words in it", () => {
    render(
      <DocsEngineProvider locale="zh-CN">
        <DocsPageLinks
          graph={graphIn("pt-BR")}
          page="content/install.md"
          graphHref="/pt/docs/graph"
        />
      </DocsEngineProvider>,
    );
    expect(screen.getByRole("region", { name: zhCN["graph.pageLinks"] })).toBeDefined();
    expect(names(listUnder(zhCN["graph.outgoing"]))).toEqual([
      ["ConfiguraçãoComo configurar.", "/pt/docs/guide/config"],
    ]);
    expect(names(listUnder(zhCN["graph.incoming"]))).toEqual([
      ["InícioO que é Tinydocs.", "/pt/docs"],
    ]);
    expect(screen.getByRole("link", { name: zhCN["graph.seeAll"] }).getAttribute("href")).toBe(
      "/pt/docs/graph",
    );
  });
});

describe("DocsGraphIndex", () => {
  it("has every page under a heading of its own, with both of its lists", () => {
    const graph = graphIn("en");
    render(<DocsGraphIndex graph={graph} />);
    const index = screen.getByRole("region", { name: en["graph.allPages"] });
    const pages = within(index).getAllByRole("article");
    expect(pages.map((page) => page.getAttribute("aria-label"))).toEqual(
      graph.nodes.map((node) => node.label),
    );
    for (const [at, node] of graph.nodes.entries()) {
      const page = pages[at];
      if (page === undefined) throw new Error(`no article for ${node.id}`);
      const heading = within(page).getByRole("heading", { level: 3 });
      expect(within(heading).getByRole("link").getAttribute("href")).toBe(node.href);
      expect(
        within(page)
          .getAllByRole("heading", { level: 4 })
          .map((h) => h.textContent),
      ).toEqual([en["graph.outgoing"], en["graph.incoming"]]);
    }
    // The index names a linked page without its sentence: the page has the sentence on its own.
    const home = pages[0];
    if (home === undefined) throw new Error("no first page");
    expect(names(within(home).getByRole("list", { name: en["graph.outgoing"] }))).toEqual([
      ["Install", "/docs/install"],
      ["Usage", "/docs/guide/usage"],
    ]);
  });
});
