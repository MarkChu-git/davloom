/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { SiteEntry, SiteFolder, SiteLink, SitePage, SiteSeparator } from "./config";
import {
  flattenPages,
  foldersTo,
  linkIsExternal,
  pathTo,
  siblingsOf,
  startsOpen,
  titlesOf,
  trailTo,
} from "./tree";
import { isExternalHref, linkHrefProblem } from "./href";

// The walks over the sidebar's tree, on a tree that has every kind of entry: groups, a folder with
// an index inside a group, a folder in a folder, separators and links.

const page = (slug: string): SitePage => ({
  slug,
  file: `docs/${slug}.md`,
  label: slug,
  description: `About ${slug}`,
});

const START = page("start");
const INSTALL = page("install");
const WRITING = page("writing");
const CODE = page("writing/code");
const DIAGRAMS = page("writing/diagrams");
const DEEP = page("writing/deep/one");
const RELEASE = page("release");
const LONE = page("lone");

const MAINTAINERS: SiteSeparator = { separator: "For maintainers" };
const SOURCE: SiteLink = { label: "Source", href: "https://example.com/source" };
const DEEPER: SiteFolder = { title: "Deeper", pages: [DEEP] };
const WRITING_FOLDER: SiteFolder = {
  title: "Writing",
  index: WRITING,
  pages: [CODE, DEEPER, DIAGRAMS],
};

const GROUPS: readonly SiteFolder[] = [
  { title: "Get started", pages: [START, INSTALL] },
  { title: "Contribute", pages: [WRITING_FOLDER, MAINTAINERS, RELEASE, SOURCE] },
  { title: "Alone", index: LONE, pages: [] },
];

describe("the pages of the tree", () => {
  it("are in reading order: a folder's index before its entries, links and separators left out", () => {
    expect(flattenPages(GROUPS).map((p) => p.slug)).toEqual([
      "start",
      "install",
      "writing",
      "writing/code",
      "writing/deep/one",
      "writing/diagrams",
      "release",
      "lone",
    ]);
  });

  it("are none in an empty list, or in one of separators and links alone", () => {
    expect(flattenPages([])).toEqual([]);
    expect(flattenPages([MAINTAINERS, SOURCE])).toEqual([]);
  });
});

describe("the way to a page", () => {
  it.each([
    ["start", ["Get started"]],
    ["install", ["Get started"]],
    // A folder's index ends the way at the folder.
    ["writing", ["Contribute", "Writing"]],
    ["writing/code", ["Contribute", "Writing"]],
    ["writing/deep/one", ["Contribute", "Writing", "Deeper"]],
    ["writing/diagrams", ["Contribute", "Writing"]],
    // The separator above the page is on the way, after the folder that holds both.
    ["release", ["Contribute", "For maintainers"]],
    ["lone", ["Alone"]],
  ])("to %s passes %j", (slug, names) => {
    const path = pathTo(GROUPS, `docs/${slug}.md`);
    expect(path?.map((step) => ("title" in step ? step.title : step.separator))).toEqual(names);
  });

  it("is none to a file no page has", () => {
    expect(pathTo(GROUPS, "docs/missing.md")).toBeUndefined();
    expect(foldersTo(GROUPS, "docs/missing.md")).toEqual([]);
  });

  it("starts at the separator above a folder that holds the page", () => {
    const entries: SiteEntry[] = [MAINTAINERS, { title: "Inside", pages: [START] }];
    expect(pathTo(entries, START.file)).toEqual([MAINTAINERS, entries[1]]);
  });

  it("lists only folders when asked for the folders", () => {
    expect(foldersTo(GROUPS, RELEASE.file).map((folder) => folder.title)).toEqual(["Contribute"]);
    expect(foldersTo(GROUPS, DEEP.file).map((folder) => folder.title)).toEqual([
      "Contribute",
      "Writing",
      "Deeper",
    ]);
  });
});

describe("the siblings of a page", () => {
  it.each([
    ["start", ["install"]],
    ["writing/code", ["Deeper", "writing/diagrams"]],
    ["writing/deep/one", []],
    // The index of a folder sits beside the folder, in the list that holds it.
    ["writing", ["For maintainers", "release", "Source"]],
    // The index of a group sits beside the other groups.
    ["lone", ["Get started", "Contribute"]],
    ["missing", []],
  ])("of %s are %j", (slug, names) => {
    expect(
      siblingsOf(GROUPS, `docs/${slug}.md`).map((entry) =>
        "slug" in entry
          ? entry.slug
          : "title" in entry
            ? entry.title
            : "separator" in entry
              ? entry.separator
              : entry.label,
      ),
    ).toEqual(names);
  });
});

describe("the trail above a page", () => {
  const names = (slug: string, options?: Parameters<typeof trailTo>[2]) =>
    trailTo(GROUPS, page(slug), options).map((step) =>
      step.kind === "folder"
        ? step.folder.title
        : step.kind === "separator"
          ? `-${step.separator.separator}-`
          : `[${step.page.slug}]`,
    );

  it.each([
    ["start", {}, ["Get started"]],
    ["start", { includePage: true }, ["Get started", "[start]"]],
    // The folder whose index is the page is the page itself.
    ["writing", {}, ["Contribute"]],
    ["writing", { includePage: true }, ["Contribute", "[writing]"]],
    ["writing/deep/one", {}, ["Contribute", "Writing", "Deeper"]],
    ["release", {}, ["Contribute"]],
    ["release", { includeSeparator: true }, ["Contribute", "-For maintainers-"]],
    [
      "release",
      { includeSeparator: true, includePage: true },
      ["Contribute", "-For maintainers-", "[release]"],
    ],
    ["lone", { includePage: true }, ["[lone]"]],
    ["missing", { includePage: true }, []],
  ] as const)("of %s with %j is %j", (slug, options, expected) => {
    expect(names(slug, options)).toEqual(expected);
  });
});

describe("whether a folder starts open", () => {
  // Fumadocs' rule: collapsible === false || active || (defaultOpen ?? defaultOpenLevel >= depth).
  it.each([
    [{ collapsible: false }, { depth: 5, active: false, defaultOpenLevel: 0 }, true],
    [{}, { depth: 3, active: true, defaultOpenLevel: 0 }, true],
    [{ defaultOpen: false }, { depth: 1, active: true, defaultOpenLevel: 0 }, true],
    [{ defaultOpen: true }, { depth: 9, active: false, defaultOpenLevel: 0 }, true],
    [{ defaultOpen: false }, { depth: 1, active: false, defaultOpenLevel: 3 }, false],
    [{}, { depth: 1, active: false, defaultOpenLevel: 1 }, true],
    [{}, { depth: 2, active: false, defaultOpenLevel: 1 }, false],
    [{}, { depth: 1, active: false, defaultOpenLevel: 0 }, false],
  ] as const)("%j at %j: %s", (folder, where, open) => {
    expect(startsOpen(folder, where)).toBe(open);
  });

  it("matches Fumadocs' rule for every combination", () => {
    fc.assert(
      fc.property(
        fc.option(fc.boolean(), { nil: undefined }),
        fc.option(fc.boolean(), { nil: undefined }),
        fc.integer({ min: 1, max: 10 }),
        fc.boolean(),
        fc.integer({ min: 0, max: 10 }),
        (collapsible, defaultOpen, depth, active, defaultOpenLevel) => {
          const open = startsOpen(
            { collapsible, defaultOpen },
            { depth, active, defaultOpenLevel },
          );
          expect(open).toBe(
            collapsible === false || active || (defaultOpen ?? defaultOpenLevel >= depth),
          );
        },
      ),
    );
  });
});

describe("whether a link of the sidebar may have an address", () => {
  it.each([
    ["/reference", undefined],
    ["/zh/docs/a?b#c", undefined],
    ["https://example.com/x", undefined],
    ["HTTP://example.com", undefined],
    ["mailto:team@example.com", undefined],
    ["//cdn.example/x", undefined],
    ["", "has no address"],
    ["  ", "has no address"],
    ["reference", "is not a path from the site's root"],
    ["./reference", "is not a path from the site's root"],
    ["#part", "is not a path from the site's root"],
    ["/\\evil.com", "reads as another site's"],
    ["\\evil.com", "reads as another site's"],
    ["javascript:alert(1)", "scheme javascript: is not"],
    ["JavaScript:alert(1)", "scheme javascript: is not"],
    ["data:text/html,x", "scheme data: is not"],
    ["ftp://example.com", "scheme ftp: is not"],
    ["//", "is not a whole address"],
    ["https://", "is not a whole address"],
    ["/\t/evil.com", "control character"],
    ["/a\nb", "control character"],
  ])("%j: %s", (href, problem) => {
    const found = linkHrefProblem(href);
    if (problem === undefined) expect(found).toBeUndefined();
    else expect(found).toContain(problem);
  });

  it("takes only addresses a browser keeps on the site, or sends over http, https or email", () => {
    const BASE = new URL("https://docs.example/docs/page");
    const href = fc.string({
      unit: fc.constantFrom("/", "\\", "\t", " ", "a", "j", ":", ".", "%", "?", "#"),
      maxLength: 12,
    });
    fc.assert(
      fc.property(href, (address) => {
        if (linkHrefProblem(address) !== undefined) return;
        const url = new URL(address, BASE);
        if (isExternalHref(address)) {
          expect(["http:", "https:", "mailto:"]).toContain(url.protocol);
        } else {
          expect(url.origin).toBe(BASE.origin);
          expect(address.startsWith("/")).toBe(true);
        }
      }),
      { numRuns: 2000 },
    );
  });
});

describe("whether an address is on another site", () => {
  it.each([
    ["https://example.com", true],
    ["http://example.com/a", true],
    ["mailto:someone@example.com", true],
    ["git+ssh://host/repo", true],
    ["a.b-c+d:rest", true],
    ["//example.com/path", true],
    ["/\\evil.com", true],
    ["\\evil.com", true],
    ["\\\\evil.com", true],
    ["/\t/evil.com", true],
    [" //evil.com", true],
    ["\n/\\evil.com", true],
    ["/docs/start", false],
    ["docs/start", false],
    ["#part", false],
    ["?q=1", false],
    [":nothing", false],
    ["1http://example.com", false],
    ["ht tp://example.com", false],
    ["/a:b", false],
    ["", false],
  ])("%j: %s", (href, external) => {
    expect(isExternalHref(href)).toBe(external);
  });

  it("is so for every scheme followed by a colon, and never for a path from the root", () => {
    const scheme = fc
      .tuple(
        fc.constantFrom(..."abcxyzABCXYZ".split("")),
        fc.array(fc.constantFrom(..."az09+-.AZ".split("")), { maxLength: 10 }),
      )
      .map(([first, rest]) => first + rest.join(""));
    fc.assert(
      fc.property(scheme, fc.string(), (name, rest) => {
        expect(isExternalHref(`${name}:${rest}`)).toBe(true);
        expect(isExternalHref(`/${name}:${rest}`)).toBe(false);
      }),
    );
  });

  it("is so for every address a browser takes to another site", () => {
    const BASE = "https://docs.example/docs/page";
    const href = fc.string({
      unit: fc.constantFrom("/", "\\", "\t", "\n", " ", "a", "h", ":", ".", "%", "?", "#"),
      maxLength: 12,
    });
    fc.assert(
      fc.property(href, (address) => {
        let origin: string;
        try {
          origin = new URL(address, BASE).origin;
        } catch {
          return;
        }
        if (origin !== new URL(BASE).origin) expect(isExternalHref(address)).toBe(true);
      }),
      { numRuns: 2000 },
    );
  });

  it("decides a link of the sidebar as it says, or from its address", () => {
    expect(linkIsExternal({ label: "a", href: "https://example.com" })).toBe(true);
    expect(linkIsExternal({ label: "a", href: "/docs" })).toBe(false);
    expect(linkIsExternal({ label: "a", href: "/docs", external: true })).toBe(true);
    expect(linkIsExternal({ label: "a", href: "https://example.com", external: false })).toBe(
      false,
    );
  });
});

describe("the titles a translation names", () => {
  it("are every folder, separator and link, each once, in the order of the sidebar", () => {
    expect(titlesOf([...GROUPS, { title: "Get started", pages: [SOURCE] }])).toEqual([
      "Get started",
      "Contribute",
      "Writing",
      "Deeper",
      "For maintainers",
      "Source",
      "Alone",
    ]);
  });
});
