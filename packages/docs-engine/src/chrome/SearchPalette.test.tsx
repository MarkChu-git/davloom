import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tinyContent, tinyNav } from "../site/fixture";
import { buildIndex, createDocsFinder } from "../search/search";
import { createAppearance } from "./appearance";
import { DocsChromeProvider, type DocsChromeHost } from "./host";
import { Marked, SearchPalette } from "./SearchPalette";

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
