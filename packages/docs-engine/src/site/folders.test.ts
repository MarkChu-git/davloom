/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import { Book, Link2 } from "lucide-react";
import { describe, expect, it } from "vitest";
import { createDocsContent } from "../content/content";
import { docsSidebarEntries } from "../chrome/sidebar";
import type { DocsNavEntry, DocsNavFolder, DocsNavSection } from "../chrome/nav";
import {
  defineDocsSite,
  isSiteFolder,
  isSiteLink,
  isSitePage,
  type DocsSiteConfig,
  type SiteEntry,
  type SiteFolder,
  type SitePage,
} from "./config";
import { tinySite, type TinyLocale } from "./fixture";
import { createLocales, type DocsLanguage } from "./locales";
import { createSiteNav } from "./nav";

// A site whose sidebar has folders, separators and links, as Fumadocs' page tree has them, and
// what the description, the navigation, the content and the sidebar's entries make of it.

const page = (slug: string, file = `docs/${slug}.md`, icon?: string): SitePage => ({
  slug,
  file,
  label: `Label ${slug}`,
  description: `About ${slug}.`,
  ...(icon === undefined ? {} : { icon }),
});

const START = page("start");
const GUIDE = page("guide", "docs/guide.md", "book");
const GUIDE_ONE = page("guide/one");
const GUIDE_DEEP = page("guide/deep/two");
const RELEASE = page("release");
const LAST = page("last");

const DEEP: SiteFolder = { title: "Deep", pages: [GUIDE_DEEP] };
const GUIDE_FOLDER: SiteFolder = {
  title: "Guide",
  icon: "book",
  index: GUIDE,
  pages: [GUIDE_ONE, DEEP],
};

const GROUPS: readonly SiteFolder[] = [
  {
    title: "Start",
    pages: [
      START,
      GUIDE_FOLDER,
      { separator: "Maintainers" },
      RELEASE,
      { label: "Source", href: "https://git.example/tiny", icon: "github" },
      { label: "Status", href: "/status" },
    ],
  },
  { title: "Folded", collapsible: true, pages: [LAST] },
];

const config = (overrides: Partial<DocsSiteConfig<TinyLocale>> = {}) =>
  defineDocsSite<TinyLocale>({
    ...(tinySite as DocsSiteConfig<TinyLocale>),
    translations: {
      "pt-BR": {
        groups: { Start: "Começar", Guide: "Guia", Maintainers: "Mantenedores", Source: "Fonte" },
        pages: { "docs/guide.md": { label: "Guia", description: "O guia." } },
      },
    },
    groups: GROUPS,
    ...overrides,
  });

const nav = createSiteNav(config());

describe("the kinds of entry", () => {
  const kinds = (entry: SiteEntry) =>
    [isSitePage(entry), isSiteFolder(entry), isSiteLink(entry)].map(Number).join("");
  it.each([
    [START, "100"],
    [GUIDE_FOLDER, "010"],
    [{ label: "x", href: "/x" }, "001"],
    [{ separator: "x" }, "000"],
  ] as const)("%j is %s (page, folder, link)", (entry, expected) => {
    expect(kinds(entry)).toBe(expected);
  });
});

describe("a description with folders, separators and links", () => {
  const withPages =
    (...pages: SiteEntry[]) =>
    () =>
      config({ groups: [{ title: "G", pages }] });

  it.each([
    [
      "two pages with one slug in different folders",
      [page("a"), { title: "F", pages: [page("a", "b.md")] }],
      'the slug "a"',
    ],
    [
      "a folder's index with a page's file",
      [page("a"), { title: "F", index: page("b", "docs/a.md"), pages: [] }],
      "the file docs/a.md",
    ],
    ["a folder with no title", [{ title: " ", pages: [] }], "has no title"],
    [
      "a link with no address",
      [{ label: "Nowhere", href: "" }],
      'the link "Nowhere" has no address',
    ],
    ["a separator with no label", [{ separator: "  " }], "a separator has no label"],
    [
      "a link with a relative address",
      [{ label: "Reference", href: "reference" }],
      'the link "Reference" has the address reference, which is not a path from the site\'s root',
    ],
    [
      "a link a browser reads as another site's",
      [{ label: "Away", href: "/\\evil.com" }],
      'the link "Away" has the address /\\evil.com, which a browser reads as another site\'s',
    ],
    [
      "a link that runs script",
      [{ label: "Run", href: "javascript:alert(1)" }],
      'the link "Run" has the address javascript:alert(1), whose scheme javascript: is not',
    ],
    [
      "a link in a folder with a scheme other than http, https or mailto",
      [{ title: "More", pages: [{ label: "Files", href: "ftp://files.example" }] }],
      'the link "Files" has the address ftp://files.example, whose scheme ftp:',
    ],
  ] satisfies [string, SiteEntry[], string][])("is refused for %s", (_, pages, message) => {
    expect(withPages(...pages)).toThrow(message);
  });

  it("is refused for a group with no title", () => {
    expect(() => config({ groups: [{ title: "", pages: [] }] })).toThrow("has no title");
  });

  it.each([-1, 1.5, Number.NaN])("is refused for a sidebar opened %s levels deep", (level) => {
    expect(() => config({ sidebar: { defaultOpenLevel: level } })).toThrow("defaultOpenLevel");
  });

  it.each([0, 1, 7])("takes a sidebar opened %i levels deep", (level) => {
    expect(config({ sidebar: { defaultOpenLevel: level } }).sidebar?.defaultOpenLevel).toBe(level);
  });
});

describe("the navigation of a tree", () => {
  it("reads the pages in order, a folder's index first, and pages through them so", () => {
    expect(nav.pages.map((p) => p.slug)).toEqual([
      "start",
      "guide",
      "guide/one",
      "guide/deep/two",
      "release",
      "last",
    ]);
    expect(nav.neighbours(GUIDE).previous).toBe(START);
    expect(nav.neighbours(GUIDE).next).toBe(GUIDE_ONE);
    expect(nav.neighbours(RELEASE).next).toBe(LAST);
  });

  it("finds the group a page in a folder is in", () => {
    expect(nav.groupOf(GUIDE_DEEP)?.title).toBe("Start");
    expect(nav.groupOf(LAST)?.title).toBe("Folded");
  });

  it("finds the way to a page, its trail and its siblings", () => {
    expect(
      nav.pathOf(GUIDE_DEEP)?.map((step) => ("title" in step ? step.title : step.separator)),
    ).toEqual(["Start", "Guide", "Deep"]);
    expect(nav.pathOf(page("none"))).toBeUndefined();
    expect(nav.trailOf(GUIDE).map((step) => step.kind)).toEqual(["folder"]);
    expect(nav.trailOf(GUIDE, { includePage: true }).map((step) => step.kind)).toEqual([
      "folder",
      "page",
    ]);
    expect(nav.trailOf(RELEASE, { includeSeparator: true }).map((step) => step.kind)).toEqual([
      "folder",
      "separator",
    ]);
    expect(nav.siblingsOf(GUIDE_ONE)).toEqual([DEEP]);
    expect(nav.siblingsOf(LAST)).toEqual([]);
  });

  it("prerenders every page of every folder in every language", () => {
    expect(nav.prerenderedPaths).toContain("/docs/guide/deep/two");
    expect(nav.prerenderedPaths).toContain("/pt/docs/guide");
  });
});

describe("the languages' writing direction and fallback", () => {
  const EN: DocsLanguage<"en" | "ar" | "de"> = {
    tag: "en",
    segment: "",
    name: "English",
    ogLocale: "en_US",
  };
  const AR: DocsLanguage<"en" | "ar" | "de"> = {
    tag: "ar",
    segment: "ar",
    name: "العربية",
    ogLocale: "ar_AR",
    dir: "rtl",
  };
  const DE: DocsLanguage<"en" | "ar" | "de"> = {
    tag: "de",
    segment: "de",
    name: "Deutsch",
    ogLocale: "de_DE",
    dir: "ltr",
  };
  const make = (fallback?: "en" | "ar" | "de" | null) =>
    createLocales({ default: "en", list: [EN, AR, DE], storageKey: "k", fallback });

  it.each([
    ["en", "ltr"],
    ["ar", "rtl"],
    ["de", "ltr"],
  ] as const)("writes %s %s", (locale, dir) => {
    expect(make().dirOf(locale)).toBe(dir);
  });

  it.each([
    [undefined, "en"],
    ["de", "de"],
    [null, null],
  ] as const)("falls back, when told %j, to %j", (fallback, expected) => {
    expect(make(fallback).FALLBACK_LOCALE).toBe(expected);
  });

  it("refuses a fallback language that is not listed", () => {
    expect(() =>
      createLocales<"en" | "ar" | "de" | "fr">({
        default: "en",
        list: [EN, AR, DE],
        storageKey: "k",
        fallback: "fr",
      }),
    ).toThrow("The fallback language fr is not listed");
  });
});

describe("the Markdown of a page with no translation", () => {
  const SOURCES = {
    "docs/start.md": "# Start\n",
    "docs/guide.md": "# Guide\n",
    "content/pt-BR/docs/guide.md": "# Guia\n",
  };
  const updated = (file: string) =>
    file.startsWith("content/pt-BR") ? "2026-01-02" : "2026-01-01";

  it("is the fallback language's, and says which language is shown", () => {
    const content = createDocsContent(nav, { sources: SOURCES, updated });
    expect(content.sourceOf(START, "pt-BR")).toBe("# Start\n");
    expect(content.shownLocale(START, "pt-BR")).toBe("en");
    expect(content.lastUpdated(START, "pt-BR")).toBe("2026-01-01");
    expect(content.sourceOf(GUIDE, "pt-BR")).toBe("# Guia\n");
    expect(content.shownLocale(GUIDE, "pt-BR")).toBe("pt-BR");
    expect(content.shownLocale(GUIDE)).toBe("en");
    expect(content.lastUpdated(GUIDE, "pt-BR")).toBe("2026-01-02");
  });

  it("is refused when the site has no fallback, or the fallback has no file either", () => {
    const strict = createSiteNav(config({ languages: { ...tinySite.languages, fallback: null } }));
    const content = createDocsContent(strict, { sources: SOURCES });
    expect(() => content.sourceOf(START, "pt-BR")).toThrow(
      "The documentation has no file content/pt-BR/docs/start.md",
    );
    expect(() => createDocsContent(nav, { sources: SOURCES }).sourceOf(RELEASE, "pt-BR")).toThrow(
      "The documentation has no file content/pt-BR/docs/release.md",
    );
    expect(() => createDocsContent(nav, { sources: SOURCES }).sourceOf(RELEASE)).toThrow(
      "The documentation has no file docs/release.md",
    );
  });

  it("falls back to a language other than the default when told to", () => {
    const toPt = createSiteNav(config({ languages: { ...tinySite.languages, fallback: "pt-BR" } }));
    const content = createDocsContent(toPt, {
      sources: { ...SOURCES, "content/pt-BR/docs/release.md": "# Lançamento\n" },
    });
    expect(content.sourceOf(RELEASE, "en")).toBe("# Lançamento\n");
    expect(content.shownLocale(RELEASE, "en")).toBe("pt-BR");
  });
});

describe("the sidebar's entries", () => {
  const ICONS = { book: Book, github: Link2 };
  const entries = (
    current: SitePage | undefined,
    locale: TinyLocale = "en",
    site = nav,
  ): DocsNavEntry[] => docsSidebarEntries(site, { current, locale, icons: ICONS });
  const folderIn = (list: readonly DocsNavEntry[], name: string) =>
    list.find((entry): entry is DocsNavFolder => "folder" in entry && entry.folder === name);
  const sectionIn = (list: readonly DocsNavEntry[], name: string) =>
    list.find((entry): entry is DocsNavSection => "title" in entry && entry.title === name);

  it("are a section for a plain group, and a folder for one that folds", () => {
    const list = entries(START);
    expect(sectionIn(list, "Start")?.items).toHaveLength(6);
    const folded = folderIn(list, "Folded");
    expect(folded).toMatchObject({ collapsible: true, defaultOpen: false, href: undefined });
    expect(entries(LAST).map((entry) => "folder" in entry && entry.defaultOpen)).toEqual([
      false,
      true,
    ]);
  });

  it("mark the page being read, give pages, folders and links their icons and keep links in the language", () => {
    const items = sectionIn(entries(START, "pt-BR"), "Começar")?.items ?? [];
    expect(items[0]).toMatchObject({
      label: "Label start",
      href: "/pt/docs/start",
      isCurrent: true,
    });
    expect(items[1]).toMatchObject({
      folder: "Guia",
      href: "/pt/docs/guide",
      isCurrent: false,
      icon: Book,
      collapsible: true,
      defaultOpen: false,
    });
    expect(items[2]).toEqual({ separator: "Mantenedores" });
    expect(items[4]).toMatchObject({
      label: "Fonte",
      href: "https://git.example/tiny",
      external: true,
      icon: Link2,
    });
    expect(items[5]).toMatchObject({ label: "Status", href: "/pt/status", external: false });
  });

  it("open the folders that hold the page being read, at every depth", () => {
    const guide = folderIn(sectionIn(entries(GUIDE_DEEP), "Start")?.items ?? [], "Guide");
    expect(guide?.defaultOpen).toBe(true);
    expect(folderIn(guide?.items ?? [], "Deep")?.defaultOpen).toBe(true);
    const onIndex = folderIn(sectionIn(entries(GUIDE), "Start")?.items ?? [], "Guide");
    expect(onIndex).toMatchObject({ isCurrent: true, defaultOpen: true });
    expect(folderIn(onIndex?.items ?? [], "Deep")?.defaultOpen).toBe(false);
    expect(sectionIn(entries(undefined), "Start")?.items[0]).toMatchObject({ isCurrent: false });
  });

  it("open folders down to the level the site says", () => {
    const deep = createSiteNav(config({ sidebar: { defaultOpenLevel: 2 } }));
    const guide = folderIn(
      sectionIn(entries(undefined, "en", deep), "Start")?.items ?? [],
      "Guide",
    );
    expect(guide?.defaultOpen).toBe(true);
    expect(folderIn(guide?.items ?? [], "Deep")?.defaultOpen).toBe(false);
    expect(folderIn(entries(undefined, "en", deep), "Folded")?.defaultOpen).toBe(true);
  });

  it("make a group with an index or an icon a folder that stays open unless it says it folds", () => {
    const site = createSiteNav(
      config({
        groups: [
          { title: "Indexed", index: page("i"), pages: [page("j")] },
          { title: "Iconic", icon: "book", pages: [page("k")] },
          { title: "Kept", collapsible: false, pages: [page("l")] },
        ],
      }),
    );
    expect(entries(undefined, "en", site)).toMatchObject([
      { folder: "Indexed", href: "/docs/i", collapsible: false, defaultOpen: true },
      { folder: "Iconic", icon: Book, collapsible: false, defaultOpen: true },
      { title: "Kept" },
    ]);
  });

  it("refuse an icon name the host gave no icon for", () => {
    const site = createSiteNav(
      config({ groups: [{ title: "G", pages: [page("x", "x.md", "nope")] }] }),
    );
    expect(() => entries(undefined, "en", site)).toThrow('The sidebar has no icon named "nope"');
    expect(() => docsSidebarEntries(nav, { current: undefined, locale: "en" })).toThrow(
      'The sidebar has no icon named "book"',
    );
  });
});
