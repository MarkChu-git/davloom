/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { headingsOf } from "../markdown/headings";
import { withFrontmatter } from "../markdown/frontmatter";
import { defineDocsSite } from "../site/config";
import { TINY_SOURCES, tinyContent, tinyNav, tinySite, type TinyLocale } from "../site/fixture";
import { createSiteNav } from "../site/nav";
import { createDocsContent, docsPageMeta, firstHeading } from "./content";

const { pages } = tinyNav;
const [home, install, usage, config, faq] = pages;

describe("the Markdown of the tiny site", () => {
  it("reads each page in each language from the file the navigation names", () => {
    expect(tinyContent.sourceOf(install!)).toBe(TINY_SOURCES["content/install.md"]);
    expect(tinyContent.sourceOf(install!, "en")).toBe(TINY_SOURCES["content/install.md"]);
    expect(tinyContent.sourceOf(usage!, "pt-BR")).toBe(TINY_SOURCES["content/pt-BR/docs/usage.md"]);
  });

  it("refuses a page whose file the host did not give, naming the file it looked for", () => {
    expect(() => tinyContent.sourceOf({ ...home!, file: "docs/none.md" })).toThrow(
      "The documentation has no file docs/none.md",
    );
    expect(() => tinyContent.sourceOf({ ...home!, file: "docs/none.md" }, "pt-BR")).toThrow(
      "The documentation has no file content/pt-BR/docs/none.md",
    );
  });

  it("has the files of every page in both languages, headings level by level", () => {
    for (const page of pages) {
      const english = headingsOf(tinyContent.sourceOf(page, "en"));
      const portuguese = headingsOf(tinyContent.sourceOf(page, "pt-BR"));
      expect(portuguese.map((heading) => heading.level)).toEqual(
        english.map((heading) => heading.level),
      );
    }
  });

  it("lists every page with its Markdown, in the order of the sidebar", () => {
    expect(tinyContent.allSources().map(([page]) => page)).toEqual(pages);
    expect(tinyContent.allSources("pt-BR").map(([, text]) => text.split("\n")[0])).toEqual([
      "# Tinydocs",
      "# Instalar",
      "# Uso",
      "# Configuração",
      "# Perguntas",
    ]);
  });

  it("gives a page's title, its first heading, in the language", () => {
    expect(pages.map((page) => tinyContent.titleOf(page))).toEqual([
      "Tinydocs",
      "Install",
      "Usage",
      "Configuration",
      "FAQ",
    ]);
    expect(tinyContent.titleOf(faq!, "pt-BR")).toBe("Perguntas");
  });

  it("falls back to the label of a page that has no heading", () => {
    const bare = createDocsContent(tinyNav, {
      sources: { ...TINY_SOURCES, "content/faq.md": "No heading here.\n" },
    });
    expect(bare.titleOf(faq!)).toBe("FAQ");
  });

  it.each([
    ["# Using \\<Tabs\\>\n", "Using <Tabs>"],
    ["# Chosen [#mine]\n", "Chosen"],
    ["```md\n# Not this\n```\n\n# This one\n", "This one"],
    ["## Only a second level\n", "FAQ"],
    ["# Configure `wrangler.toml`\n", "Configure wrangler.toml"],
    ["# Read [the guide](guide.md) first\n", "Read the guide first"],
    ["# Escaped \\[l\\](u) and \\`t\\`\n", "Escaped [l](u) and `t`"],
    ["# Learn C#\n", "Learn C#"],
    ["  # Indented title\n", "Indented title"],
    ["```\n```js\n# Not this\n```\n# This one\n", "This one"],
    [
      withFrontmatter(
        "---\ntitle: 'Configure `wrangler.toml` & [l](u) <T> {p} *s* _u_ \\ #'\n---\n",
      ),
      "Configure `wrangler.toml` & [l](u) <T> {p} *s* _u_ \\ #",
    ],
  ])("takes the title of %j as a reader sees it", (source, title) => {
    const content = createDocsContent(tinyNav, {
      sources: { ...TINY_SOURCES, "content/faq.md": source },
    });
    expect(content.titleOf(faq!)).toBe(title);
  });

  it("says when a file last changed, or nothing where that is not known", () => {
    expect(tinyContent.lastUpdated(faq!)).toBe("2026-01-02T03:04:05+00:00");
    expect(tinyContent.lastUpdated(faq!, "pt-BR")).toBeUndefined();
    expect(tinyContent.lastUpdated(home!)).toBeUndefined();
    const unknown = createDocsContent(tinyNav, { sources: TINY_SOURCES });
    expect(unknown.lastUpdated(faq!)).toBeUndefined();
  });
});

describe("firstHeading", () => {
  const LS = String.fromCharCode(0x2028);
  const PS = String.fromCharCode(0x2029);

  it.each([
    ["# Title", "Title"],
    ["# Title\n\nbody", "Title"],
    ["intro\n\n# Title\n", "Title"],
    ["#   Spaced   \n", "Spaced"],
    ["#\tTabbed\n", "Tabbed"],
    ["## Second\n# First\n", "First"],
    ["#nospace\n# Real\n", "Real"],
    ["text # not at the start\n# Real", "Real"],
    ["# A\r\nbody\r\n# B\r\n", "A"],
    ["\r# After a carriage return", "After a carriage return"],
    [`${LS}# After a line separator`, "After a line separator"],
    [`# Up to${PS}the paragraph separator`, "Up to"],
    // A line break counts as a space after the `#`, as `/^#\s+(.+)$/m` took it.
    ["#\nTitle on the next line", "Title on the next line"],
    ["#\n\n\n  Far below\nmore", "Far below"],
    // Spaces that run to the end leave the heading their last one that is no line break.
    ["#  ", ""],
    ["#  \n", ""],
    ["# \t", ""],
  ])("reads %j as %j", (text, expected) => {
    expect(firstHeading(text)).toBe(expected);
  });

  it.each([
    "",
    "no heading",
    "#",
    "# ",
    "#\n",
    "#\n\n",
    "\n# \n",
    "#nospace",
    " # indented",
    "## two",
  ])("finds no heading in %j", (text) => {
    expect(firstHeading(text)).toBeUndefined();
  });

  it("is what the regular expression it replaces did, on text made of its own pieces", () => {
    const piece = fc.constantFrom(
      "#",
      "# ",
      "##",
      " ",
      "  ",
      "\t",
      "\n",
      "\n",
      "\r",
      "\r\n",
      LS,
      PS,
      " ",
      "﻿",
      "a",
      "Title",
      "x y",
      "`",
    );
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 14 }), (parts) => {
        const text = parts.join("");
        const old = text.match(/^#\s+(.+)$/m)?.[1]?.trim();
        expect(firstHeading(text)).toBe(old);
      }),
      { numRuns: 5000 },
    );
  });

  it("reads long runs of spaces, line breaks and hashes in a single pass", () => {
    const started = performance.now();
    for (const text of [
      `#${" ".repeat(200_000)}`,
      `#${"\n".repeat(200_000)}`,
      `#${" \n".repeat(100_000)}x`,
      "#\n".repeat(100_000),
      "# \n".repeat(100_000),
      "#".repeat(200_000),
    ]) {
      firstHeading(text);
    }
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe("where a heading's anchor goes in the other language", () => {
  it("carries every heading of every page to the other language and back", () => {
    for (const page of pages) {
      const english = headingsOf(tinyContent.sourceOf(page, "en"));
      const portuguese = headingsOf(tinyContent.sourceOf(page, "pt-BR"));
      expect(portuguese).toHaveLength(english.length);
      for (const [index, heading] of english.entries()) {
        const there = tinyContent.anchorAcross(page, "en", "pt-BR", heading.id);
        expect(there).toBe(portuguese[index]?.id);
        expect(tinyContent.anchorAcross(page, "pt-BR", "en", there)).toBe(heading.id);
        expect(tinyContent.anchorAcross(page, "en", "en", heading.id)).toBe(heading.id);
      }
      expect(tinyContent.anchorAcross(page, "en", "pt-BR", "no-such-heading")).toBe(
        "no-such-heading",
      );
    }
  });

  it("names a heading that was translated with its own anchor, wherever the link is written", () => {
    const anchorOf = tinyContent.anchorIn("pt-BR");
    expect(tinyContent.anchorAcross(config!, "en", "pt-BR", "options")).toBe("opções");
    expect(anchorOf(config!, "options")).toBe("opções");
    expect(anchorOf(config!, "no-such-heading")).toBe("no-such-heading");
    expect(tinyContent.anchorIn("en")(config!, "options")).toBe("options");
    expect(tinyNav.resolveLink("docs/usage.md", "config.md#options", "pt-BR", anchorOf)).toBe(
      "/pt/docs/guide/config#opções",
    );
  });

  describe("settledFragment", () => {
    const ids = (locale: "en" | "pt-BR") =>
      new Set(headingsOf(tinyContent.sourceOf(config!, locale)).map((heading) => heading.id));
    const english = ids("en");
    const portuguese = ids("pt-BR");

    it("keeps a fragment that the page has", () => {
      expect(tinyContent.settledFragment(config, "en", "options", (id) => english.has(id))).toBe(
        "options",
      );
      expect(
        tinyContent.settledFragment(config, "pt-BR", "opções", (id) => portuguese.has(id)),
      ).toBe("opções");
    });

    it("turns the other language's anchor into the page's own, both ways", () => {
      expect(
        tinyContent.settledFragment(config, "pt-BR", "options", (id) => portuguese.has(id)),
      ).toBe("opções");
      expect(tinyContent.settledFragment(config, "en", "opções", (id) => english.has(id))).toBe(
        "options",
      );
    });

    it("finds a heading by the anchor it had before anchors kept every script, in either language", () => {
      // `op-es` is what `Opções` was before: the letters outside a-z made a hyphen.
      expect(
        tinyContent.settledFragment(config, "pt-BR", "op-es", (id) => portuguese.has(id)),
      ).toBe("opções");
      expect(tinyContent.settledFragment(config, "en", "op-es", (id) => english.has(id))).toBe(
        "options",
      );
      expect(tinyContent.anchorAcross(config!, "pt-BR", "pt-BR", "op-es")).toBe("opções");
      expect(tinyContent.languageChoices("/pt/docs/guide/config", "op-es")).toEqual([
        { locale: "en", name: "English", href: "/docs/guide/config#options" },
        { locale: "pt-BR", name: "Português", href: "/pt/docs/guide/config#opções" },
      ]);
    });

    it("drops a fragment that names nothing, and leaves an empty one empty", () => {
      expect(
        tinyContent.settledFragment(config, "pt-BR", "no-such-heading", (id) => portuguese.has(id)),
      ).toBe("");
      expect(tinyContent.settledFragment(config, "en", "", () => false)).toBe("");
    });

    it("has no other language's anchors for a page that is no part of the documentation", () => {
      expect(tinyContent.settledFragment(undefined, "pt-BR", "x", () => false)).toBe("");
      expect(tinyContent.settledFragment(undefined, "pt-BR", "x", (id) => id === "x")).toBe("x");
    });

    it("tries each of the other languages on a site that has more than two", () => {
      const three = defineDocsSite<TinyLocale | "de">({
        ...tinySite,
        languages: {
          default: "en",
          list: [
            ...tinySite.languages.list,
            { tag: "de", segment: "de", name: "Deutsch", ogLocale: "de_DE" },
          ],
          storageKey: "k",
        },
      });
      const nav = createSiteNav(three);
      const content = createDocsContent(nav, {
        sources: {
          ...TINY_SOURCES,
          "content/de/docs/config.md": "# Konfiguration\n\n## Optionen\n\n## Und mehr\n",
        },
      });
      const exists = (id: string) => ["optionen", "und-mehr"].includes(id);
      // The fragment came from the English page (`options` is the second heading), or from the
      // Portuguese one (`opções`): either maps to the German heading at the same place.
      expect(content.settledFragment(config, "de", "options", exists)).toBe("optionen");
      expect(content.settledFragment(config, "de", "opções", exists)).toBe("optionen");
      expect(content.settledFragment(config, "de", "elsewhere", exists)).toBe("");
    });
  });

  describe("settleFragment, which the chrome asks", () => {
    const ask = (locale: string, pathname: string, fragment: string, ids: string[]) =>
      tinyContent.settleFragment({ locale, pathname, fragment, exists: (id) => ids.includes(id) });

    it("finds the page from the address, with the language segment", () => {
      expect(ask("pt-BR", "/pt/docs/guide/config", "options", ["opções"])).toBe("opções");
      expect(ask("en", "/docs/guide/config", "opções", ["options"])).toBe("options");
      expect(ask("en", "/docs/guide/config", "options", ["options"])).toBe("options");
    });

    it("takes a language it does not know for the default one, and a page it does not know for none", () => {
      expect(ask("fr", "/docs/guide/config", "opções", ["options"])).toBe("options");
      expect(ask("en", "/docs/unknown", "options", ["other"])).toBe("");
    });
  });
});

describe("the languages a page can be read in", () => {
  it("gives the page's address in each, with its fragment mapped to the heading there", () => {
    expect(tinyContent.languageChoices("/docs/guide/config", "")).toEqual([
      { locale: "en", name: "English", href: "/docs/guide/config" },
      { locale: "pt-BR", name: "Português", href: "/pt/docs/guide/config" },
    ]);
    expect(tinyContent.languageChoices("/docs/guide/config", "options")).toEqual([
      { locale: "en", name: "English", href: "/docs/guide/config#options" },
      { locale: "pt-BR", name: "Português", href: "/pt/docs/guide/config#opções" },
    ]);
    expect(tinyContent.languageChoices("/pt/docs/guide/config", "opções")).toEqual([
      { locale: "en", name: "English", href: "/docs/guide/config#options" },
      { locale: "pt-BR", name: "Português", href: "/pt/docs/guide/config#opções" },
    ]);
  });

  it("keeps a fragment as it is on an address that is no page of the documentation", () => {
    expect(tinyContent.languageChoices("/pt/changelog", "v2")).toEqual([
      { locale: "en", name: "English", href: "/changelog#v2" },
      { locale: "pt-BR", name: "Português", href: "/pt/changelog#v2" },
    ]);
    expect(tinyContent.languageChoices("/", "")).toEqual([
      { locale: "en", name: "English", href: "/" },
      { locale: "pt-BR", name: "Português", href: "/pt" },
    ]);
  });

  it("leads, for every page and language, to a page that exists in that language", () => {
    for (const page of pages) {
      for (const locale of tinyNav.locales.LOCALES) {
        for (const choice of tinyContent.languageChoices(tinyNav.docPath(page, locale), "")) {
          const path = tinyNav.locales.withoutLocale(choice.href);
          expect(tinyNav.pageByPath(path)).toBe(page);
          expect(tinyNav.locales.localeOfPath(choice.href)).toBe(choice.locale);
        }
      }
    }
  });
});

describe("a site that loads a page's Markdown only when the page shows it", () => {
  const meta = Object.fromEntries(
    Object.entries(TINY_SOURCES).map(([file, text]) => [file, docsPageMeta(text)]),
  );
  /** The tiny site given as each page's metadata and a loader per file, with the loads it made. */
  const onDemand = (failFirst: ReadonlySet<string> = new Set()) => {
    const loads: string[] = [];
    const failed = new Set<string>();
    const load = Object.fromEntries(
      Object.entries(TINY_SOURCES).map(([file, text]) => [
        file,
        async () => {
          loads.push(file);
          if (failFirst.has(file) && !failed.has(file)) {
            failed.add(file);
            throw new Error("offline");
          }
          return text;
        },
      ]),
    );
    return { content: createDocsContent(tinyNav, { meta, load }), loads };
  };
  const locales: readonly TinyLocale[] = ["en", "pt-BR"];

  it("knows every title, anchor, link and language without loading any text", () => {
    const { content, loads } = onDemand();
    for (const locale of locales) {
      for (const page of pages) {
        expect(content.titleOf(page, locale)).toBe(tinyContent.titleOf(page, locale));
        expect(content.linksOf(page, locale)).toEqual(tinyContent.linksOf(page, locale));
        expect(content.shownLocale(page, locale)).toBe(tinyContent.shownLocale(page, locale));
        for (const heading of headingsOf(tinyContent.sourceOf(page, locale))) {
          for (const to of locales) {
            expect(content.anchorAcross(page, locale, to, heading.id)).toBe(
              tinyContent.anchorAcross(page, locale, to, heading.id),
            );
          }
        }
      }
    }
    expect(content.languageChoices("/pt-BR/docs/usage", "options")).toEqual(
      tinyContent.languageChoices("/pt-BR/docs/usage", "options"),
    );
    expect(loads).toEqual([]);
  });

  it("gives a page's text once it has loaded, and loads each file once", async () => {
    const { content, loads } = onDemand();
    expect(content.hasSource(usage!, "pt-BR")).toBe(false);
    expect(() => content.sourceOf(usage!, "pt-BR")).toThrow("has not loaded");
    const [first, second] = await Promise.all([
      content.loadSource(usage!, "pt-BR"),
      content.loadSource(usage!, "pt-BR"),
    ]);
    expect(first).toBe(TINY_SOURCES["content/pt-BR/docs/usage.md"]);
    expect(second).toBe(first);
    expect(content.hasSource(usage!, "pt-BR")).toBe(true);
    expect(content.sourceOf(usage!, "pt-BR")).toBe(first);
    expect(content.hasSource(usage!, "en")).toBe(false);
    await content.loadSource(usage!, "pt-BR");
    expect(loads).toEqual(["content/pt-BR/docs/usage.md"]);
  });

  it("tries a load that failed again on the next call", async () => {
    const { content, loads } = onDemand(new Set(["content/faq.md"]));
    await expect(content.loadSource(faq!, "en")).rejects.toThrow("offline");
    expect(content.hasSource(faq!, "en")).toBe(false);
    await expect(content.loadSource(faq!, "en")).resolves.toBe(TINY_SOURCES["content/faq.md"]);
    expect(loads).toEqual(["content/faq.md", "content/faq.md"]);
  });

  it("loads every page in every language for what reads them all", async () => {
    const { content } = onDemand();
    await content.loadAllSources();
    for (const locale of locales) {
      expect(content.allSources(locale)).toEqual(tinyContent.allSources(locale));
    }
  });

  it("refuses a file that it has no loader for", async () => {
    const content = createDocsContent(tinyNav, { meta });
    await expect(content.loadSource(install!)).rejects.toThrow("cannot load the file");
  });
});
