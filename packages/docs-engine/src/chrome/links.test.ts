import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isActivePath, normalizePath, placeLinks } from "./links";
import type { DocsTopLink } from "./nav";

// Which link of the top bar is marked, and where each shows.

describe("an address without its trailing slash", () => {
  it.each([
    ["/docs/", "/docs"],
    ["/docs", "/docs"],
    ["/", "/"],
    ["", ""],
    ["/a/b//", "/a/b/"],
  ])("of %j is %j", (path, normal) => {
    expect(normalizePath(path)).toBe(normal);
  });
});

describe("whether a link is the page's section", () => {
  it.each([
    ["/docs", "/docs", false, true],
    ["/docs/", "/docs", false, true],
    ["/docs", "/docs/", false, true],
    ["/docs", "/docs/start", false, false],
    ["/docs", "/docs/start", true, true],
    ["/docs", "/docsearch", true, false],
    ["/docs/start", "/docs", true, false],
  ])("%s at %s, nested %s: %s", (href, pathname, nested, active) => {
    expect(isActivePath(href, pathname, nested)).toBe(active);
  });

  it("holds at its own address, and below it only when nested", () => {
    const segment = fc.stringMatching(/^[a-z]{1,6}$/);
    fc.assert(
      fc.property(fc.array(segment, { minLength: 1, maxLength: 3 }), segment, (parts, more) => {
        const href = `/${parts.join("/")}`;
        expect(isActivePath(href, href)).toBe(true);
        expect(isActivePath(href, `${href}/`)).toBe(true);
        expect(isActivePath(href, `${href}/${more}`)).toBe(false);
        expect(isActivePath(href, `${href}/${more}`, true)).toBe(true);
        expect(isActivePath(href, `${href}${more}`, true)).toBe(false);
      }),
    );
  });
});

describe("the links of the top bar and of a phone's menu", () => {
  const LINKS: readonly DocsTopLink[] = [
    { label: "Docs", href: "/docs", active: "nested-url" },
    { label: "Reference", href: "/reference" },
    { label: "Blog", href: "/blog", active: "none", on: "nav" },
    { label: "Status", href: "https://status.example.com", on: "menu" },
    { label: "Chosen", href: "/elsewhere", isSelected: true, external: false, on: "all" },
    { label: "Here, in a tab", href: "/docs/start", external: true },
  ];

  it("are placed as each says, all by default", () => {
    const { nav, menu } = placeLinks(LINKS, "/docs/start");
    expect(nav.map((link) => link.label)).toEqual([
      "Docs",
      "Reference",
      "Blog",
      "Chosen",
      "Here, in a tab",
    ]);
    expect(menu.map((link) => link.label)).toEqual([
      "Docs",
      "Reference",
      "Status",
      "Chosen",
      "Here, in a tab",
    ]);
  });

  it.each([
    ["/docs/start", ["Docs", "Chosen", "Here, in a tab"]],
    ["/docs", ["Docs", "Chosen"]],
    ["/reference", ["Reference", "Chosen"]],
    ["/reference/op", ["Chosen"]],
    ["/blog", ["Chosen"]],
  ])("at %s mark %j", (pathname, marked) => {
    const { nav, menu } = placeLinks(LINKS, pathname);
    const all = [...nav, ...menu.filter((link) => !nav.includes(link))];
    expect(
      [...new Set(all.filter((link) => link.isSelected).map((link) => link.label))].toSorted(),
    ).toEqual(marked.toSorted());
  });

  it("open another site in a new tab unless told otherwise", () => {
    const { nav, menu } = placeLinks(LINKS, "/");
    const external = Object.fromEntries(
      [...nav, ...menu].map((link) => [link.label, link.external]),
    );
    expect(external).toEqual({
      Docs: false,
      Reference: false,
      Blog: false,
      Status: true,
      Chosen: false,
      "Here, in a tab": true,
    });
  });
});
