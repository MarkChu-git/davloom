import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tinyContent, tinyNav } from "../site/fixture";
import { buildIndex, createDocsFinder } from "../search/search";
import { createAppearance } from "./appearance";
import { DocsChromeProvider, type DocsChromeHost, type DocsFind } from "./host";
import { Marked, SearchPalette, groupHeadings } from "./SearchPalette";

afterEach(cleanup);

const find = createDocsFinder(tinyNav, (locale) =>
  buildIndex(tinyNav, tinyContent.allSources(locale), locale),
);

const host: DocsChromeHost = {
  pathname: "/",
  navigate: vi.fn(),
  replaceUrl: vi.fn(),
  languages: [{ locale: "en", name: "English", href: "/" }],
  rememberLanguage: vi.fn(),
  search: { load: () => Promise.resolve(find) },
  appearance: createAppearance("docs-search-palette"),
};

const open = () =>
  render(
    <DocsChromeProvider host={host}>
      <SearchPalette isOpen onOpenChange={vi.fn()} find={find} />
    </DocsChromeProvider>,
  );

describe("Marked", () => {
  it.each([
    ["Behind a reverse proxy", ["proxy"], ["proxy"]],
    ["Docker and docker", ["docker"], ["Docker", "docker"]],
    ["Nothing", [], []],
    ["Nothing", undefined, []],
  ])("marks in %j the words %j", (text, marks, marked) => {
    const { container } = render(<Marked text={text} marks={marks} />);
    expect(container.textContent).toBe(text);
    expect([...container.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual(marked);
  });
});

describe("the search palette", () => {
  it("lists the pages under the sections of the site before a query, with nothing marked", async () => {
    open();
    const pages = tinyNav.pages.length;
    expect(await screen.findAllByRole("option")).toHaveLength(pages);
    expect(document.querySelector("mark")).toBeNull();
    for (const group of tinyNav.groups) {
      expect(screen.getByRole("group", { name: group.title })).toBeDefined();
    }
  });

  it("lists the results of a query under their page, and marks the words it met", async () => {
    open();
    await userEvent.setup().type(screen.getByRole("combobox"), "optoins");
    const usage = await screen.findByRole("group", { name: "Usage" });
    const config = screen.getByRole("group", { name: "Configuration" });
    for (const group of [usage, config]) {
      const option = within(group).getByRole("option");
      expect(option.textContent).toContain("Options");
      expect(option.querySelector("mark")?.textContent).toBe("Options");
    }
  });

  it("puts a page and its headings in one group", async () => {
    open();
    await userEvent.setup().type(screen.getByRole("combobox"), "install");
    const install = await screen.findByRole("group", { name: "Install" });
    const labels = within(install)
      .getAllByRole("option")
      .map((option) => option.textContent ?? "");
    expect(labels[0]?.startsWith("Install")).toBe(true);
    expect([...install.querySelectorAll("mark")].length).toBeGreaterThan(0);
  });
});

const result = (href: string, label: string, group: string, page?: string) => ({
  href,
  label,
  detail: "",
  group,
  ...(page === undefined ? {} : { page }),
});

describe("groupHeadings", () => {
  it("names a group by its page, or by its section without one", () => {
    const headings = groupHeadings([
      result("/docs/a", "A", "Start", "A"),
      result("/docs/a#x", "X", "Start", "A"),
      result("/reference/b", "B", "API reference"),
    ]);
    expect([...headings.values()]).toEqual(["A", "API reference"]);
  });

  it("keeps two pages of one name apart, and a page named as a section", () => {
    const headings = groupHeadings([
      result("/docs/guide/options", "Options", "Guide", "Options"),
      result("/docs/config/options#a", "A", "Config", "Options"),
      result("/docs/start", "Guide", "Start", "Guide"),
      result("/x", "X", "Guide"),
      result("/docs/other/options", "Options", "Guide", "Options"),
    ]);
    expect(headings.size).toBe(5);
    expect(new Set(headings.values()).size).toBe(5);
  });

  it("gives every group a heading of its own, for any results", () => {
    const name = fc.constantFrom("A", "B", "A (S)", "S");
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            href: fc.constantFrom("/a", "/b", "/c", "/a#h", "/b#h"),
            group: fc.constantFrom("S", "T"),
            page: fc.option(name, { nil: undefined }),
          }),
          { maxLength: 10 },
        ),
        (rows) => {
          const found = rows.map((row) => result(row.href, "l", row.group, row.page));
          const headings = groupHeadings(found);
          expect(new Set(headings.values()).size).toBe(headings.size);
        },
      ),
    );
  });
});

const later: DocsFind = (query, locale) => Promise.resolve(find(query, locale));

describe("the search palette over a find that answers later", () => {
  it("lists what a promise gives, under the page of each result", async () => {
    render(
      <DocsChromeProvider host={host}>
        <SearchPalette isOpen onOpenChange={vi.fn()} find={later} />
      </DocsChromeProvider>,
    );
    expect(await screen.findAllByRole("option")).toHaveLength(tinyNav.pages.length);
    await userEvent.setup().type(screen.getByRole("combobox"), "steps");
    const install = await screen.findByRole("group", { name: "Install" });
    expect(within(install).getByRole("option").querySelector("mark")?.textContent).toBe("Steps");
  });
});
