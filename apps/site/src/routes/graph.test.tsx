import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { docsGraph } from "../content/graph";
import { DOC_PAGES, docPath, pageText } from "../content/nav";
import { en } from "../i18n/messages/en";
import { zhCN } from "../i18n/messages/zh-CN";
import type { Locale } from "../i18n/locale";
import { openSite, setUpSite } from "../testing";

// The "Links between pages" page and the block of links under each page of the documentation, as
// the browser loads them.

setUpSite();

const COPY = { en, "zh-CN": zhCN } as const;
const CASES: readonly [Locale, string][] = [
  ["en", "/docs/graph"],
  ["zh-CN", "/zh/docs/graph"],
];

describe("the map of the links between pages", () => {
  it.each(CASES)(
    "in %s, at %s, has its title, its sidebar entry, the map and every page's links",
    async (locale, path) => {
      await openSite(path);
      const words = COPY[locale];
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(words["graph.title"]);
      expect(document.title).toBe(`${words["graph.title"]} | Davloom`);
      expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
        words["graph.description"],
      );
      const sidebar = screen.getAllByRole("navigation", { name: words["nav.documentation"] })[0];
      if (sidebar === undefined) throw new Error("no sidebar");
      const entry = within(sidebar).getByRole("link", { name: words["graph.title"] });
      expect(entry.getAttribute("href")).toBe(path);
      expect(entry.getAttribute("aria-current")).toBe("page");
      expect(
        await screen.findByRole("img", { name: words["graph.chart"] }, { timeout: 10_000 }),
      ).toBeDefined();
      const index = screen.getByRole("region", { name: words["graph.allPages"] });
      expect(within(index).getAllByRole("article")).toHaveLength(DOC_PAGES.length);
      expect(
        within(index)
          .getAllByRole("article")
          .map((page) => page.getAttribute("aria-label")),
      ).toEqual(DOC_PAGES.map((page) => pageText(page, locale).label));
    },
  );
});

describe("the links under a page of the documentation", () => {
  it.each(
    (["en", "zh-CN"] as const).flatMap((locale) =>
      DOC_PAGES.map((page) => [locale, docPath(page, locale), page] as const),
    ),
  )("in %s, %s lists the pages it links to and that link to it", async (locale, path, page) => {
    await openSite(path);
    const words = COPY[locale];
    const block = screen.getByRole("region", { name: words["graph.pageLinks"] });
    const graph = docsGraph(locale);
    const hrefsUnder = (name: string, ids: readonly string[]) => {
      const expected = graph.nodes.filter((node) => ids.includes(node.id)).map((node) => node.href);
      if (expected.length === 0) return;
      const list = within(block).getByRole("list", { name });
      expect(
        within(list)
          .getAllByRole("link")
          .map((link) => link.getAttribute("href")),
      ).toEqual(expected);
    };
    hrefsUnder(
      words["graph.outgoing"],
      graph.edges.filter((edge) => edge.source === page.file).map((edge) => edge.target),
    );
    hrefsUnder(
      words["graph.incoming"],
      graph.edges.filter((edge) => edge.target === page.file).map((edge) => edge.source),
    );
    expect(
      within(block).getByRole("link", { name: words["graph.seeAll"] }).getAttribute("href"),
    ).toBe(locale === "en" ? "/docs/graph" : "/zh/docs/graph");
  });
});
