/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { defineDocsSite, type DocsSiteConfig } from "./config";
import { tinyNav, tinySite, type TinyLocale } from "./fixture";
import { createSiteNav, mapLinkDestinations, trimSlashes } from "./nav";

const { pages, groups, locales } = tinyNav;
const [home, install, usage, config, faq] = pages;

describe("a site's description", () => {
  it("is checked: no two pages share a slug or a file, and the addresses are addresses", () => {
    const base = tinySite as DocsSiteConfig<TinyLocale>;
    const page = (slug: string, file: string) => ({ slug, file, label: "L", description: "D." });
    const withPages = (...list: ReturnType<typeof page>[]) =>
      defineDocsSite({ ...base, groups: [{ title: "G", pages: list }] });
    expect(() => withPages(page("a", "x.md"), page("a", "y.md"))).toThrow('the slug "a"');
    expect(() => withPages(page("a", "x.md"), page("b", "x.md"))).toThrow("the file x.md");
    expect(() => defineDocsSite({ ...base, docsBase: "docs" })).toThrow("docsBase docs");
    expect(() => defineDocsSite({ ...base, docsBase: "/docs/" })).toThrow("docsBase /docs/");
    expect(() => defineDocsSite({ ...base, origin: "https://x.example/" })).toThrow("origin");
    expect(() => defineDocsSite({ ...base, origin: "x.example" })).toThrow("origin");
    expect(() => defineDocsSite({ ...base, translationsRoot: "content/" })).toThrow(
      "translationsRoot",
    );
  });

  it("fills in the default address of the documentation, and keeps a given one", () => {
    expect(tinySite.docsBase).toBe("/docs");
    const guide = createSiteNav(defineDocsSite({ ...tinySite, docsBase: "/guide/v1" }));
    expect(guide.docPath(home!, "en")).toBe("/guide/v1");
    expect(guide.docPath(usage!, "pt-BR")).toBe("/pt/guide/v1/guide/usage");
    expect(guide.prerenderedPaths).toContain("/pt/guide/v1/faq");
  });
});

describe("the navigation of the tiny site", () => {
  it("lists the pages in the order of the sidebar, in groups", () => {
    expect(pages.map((page) => page.slug)).toEqual([
      "",
      "install",
      "guide/usage",
      "guide/config",
      "faq",
    ]);
    expect(groups.map((group) => group.title)).toEqual(["Start", "Guide", "More"]);
    expect(tinyNav.groupOf(usage!)?.title).toBe("Guide");
    expect(tinyNav.groupOf({ ...faq!, file: "nope.md" })).toBeUndefined();
  });

  it.each([
    [home!, "en", "/docs", "/docs.md"],
    [install!, "en", "/docs/install", "/docs/install.md"],
    [usage!, "pt-BR", "/pt/docs/guide/usage", "/pt/docs/guide/usage.md"],
    [home!, "pt-BR", "/pt/docs", "/pt/docs.md"],
  ] as const)("puts %#: %s in %s at %s and its Markdown at %s", (page, locale, path, md) => {
    expect(tinyNav.docPath(page, locale)).toBe(path);
    expect(tinyNav.markdownPath(page, locale)).toBe(md);
    expect(tinyNav.basePath(page)).toBe(tinyNav.docPath(page, "en"));
  });

  it("prerenders the landing page and every page in each language", () => {
    expect(tinyNav.prerenderedPaths).toEqual([
      "/",
      ...pages.map((page) => tinyNav.docPath(page, "en")),
      "/pt",
      ...pages.map((page) => tinyNav.docPath(page, "pt-BR")),
    ]);
    expect(new Set(tinyNav.prerenderedPaths).size).toBe(tinyNav.prerenderedPaths.length);
  });

  it.each([
    ["", "Home"],
    ["install", "Install"],
    ["/guide/usage/", "Usage"],
    ["///faq///", "FAQ"],
  ])("finds the page at %j", (slug, label) => {
    expect(tinyNav.pageBySlug(slug)?.label).toBe(label);
  });

  it.each(["nope", "guide", "guide/nope", "install/extra", "Install", "/guide//usage"])(
    "finds no page at %j",
    (slug) => {
      expect(tinyNav.pageBySlug(slug)).toBeUndefined();
    },
  );

  it("finds a page from its address, in either language once the segment is off", () => {
    for (const page of pages) {
      for (const locale of locales.LOCALES) {
        const address = tinyNav.docPath(page, locale);
        expect(tinyNav.pageByPath(locales.withoutLocale(address))).toBe(page);
        expect(locales.localeOfPath(address)).toBe(locale);
      }
    }
    expect(tinyNav.pageByPath("/docs/nope")).toBeUndefined();
    expect(tinyNav.pageByPath("/")).toBeUndefined();
  });

  it("chains the pages in the order of the sidebar, by file, so a copy finds its place", () => {
    expect(tinyNav.neighbours(home!).previous).toBeUndefined();
    expect(tinyNav.neighbours(faq!).next).toBeUndefined();
    for (const [index, page] of pages.entries()) {
      const copy = structuredClone(page);
      expect(tinyNav.neighbours(copy).previous).toBe(pages[index - 1]);
      expect(tinyNav.neighbours(copy).next).toBe(pages[index + 1]);
      expect(tinyNav.groupOf(copy)).toBe(groups.find((group) => group.pages.includes(page)));
    }
  });
});

describe("the files of the other languages", () => {
  it.each([
    ["content/install.md", "content/pt-BR/install.md"],
    ["docs/usage.md", "content/pt-BR/docs/usage.md"],
    ["notes/a.md", "content/pt-BR/notes/a.md"],
    ["content/deep/er/a.md", "content/pt-BR/deep/er/a.md"],
    ["contents/a.md", "content/pt-BR/contents/a.md"],
  ])("reads %s in Portuguese as %s, and in English as itself", (file, expected) => {
    expect(tinyNav.contentFile(file, "pt-BR")).toBe(expected);
    expect(tinyNav.contentFile(file, "en")).toBe(file);
  });

  it("points the edit link at the file of the language, on the site's branch", () => {
    expect(tinyNav.editUrl(usage!)).toBe("https://git.example/tiny/docs/edit/trunk/docs/usage.md");
    expect(tinyNav.editUrl(usage!, "pt-BR")).toBe(
      "https://git.example/tiny/docs/edit/trunk/content/pt-BR/docs/usage.md",
    );
  });
});

describe("what a language says of the navigation", () => {
  it("gives a page's label and description, or the page itself", () => {
    expect(tinyNav.pageText(install!, "pt-BR")).toEqual({
      label: "Instalar",
      description: "Como instalar.",
    });
    expect(tinyNav.pageText(install!, "en")).toBe(install);
    expect(tinyNav.pageText({ ...install!, file: "constructor" }, "pt-BR")).toMatchObject({
      file: "constructor",
    });
  });

  it("gives a group's title, or its own, and never reads what every object has", () => {
    expect(tinyNav.groupTitle("Start", "pt-BR")).toBe("Começar");
    expect(tinyNav.groupTitle("Start", "en")).toBe("Start");
    expect(tinyNav.groupTitle("More", "pt-BR")).toBe("More");
    expect(tinyNav.groupTitle("constructor", "pt-BR")).toBe("constructor");
    expect(tinyNav.groupTitle("toString", "pt-BR")).toBe("toString");
  });

  it("has no translations to give when the site has none", () => {
    const { translations: _gone, ...bare } = tinySite;
    const plain = createSiteNav(defineDocsSite(bare));
    expect(plain.pageText(home!, "pt-BR")).toBe(home);
    expect(plain.groupTitle("Start", "pt-BR")).toBe("Start");
  });
});

describe("resolveLink", () => {
  const cases: readonly (readonly [string, string, string])[] = [
    // Another page: its address, with the anchor.
    ["docs/usage.md", "config.md", "/docs/guide/config"],
    ["docs/usage.md", "config.md#options", "/docs/guide/config#options"],
    ["docs/usage.md", "../content/install.md#steps", "/docs/install#steps"],
    ["content/index.md", "../docs/usage.md", "/docs/guide/usage"],
    ["content/faq.md", "./install.md", "/docs/install"],
    ["content/faq.md", "install.md#a#b", "/docs/install#a#b"],
    // A file that is not a page goes to the repository.
    ["docs/usage.md", "../src/index.ts", "https://git.example/tiny/docs/blob/trunk/src/index.ts"],
    ["docs/usage.md", "../README.md#top", "https://git.example/tiny/docs/blob/trunk/README.md#top"],
    // What needs no change.
    ["docs/usage.md", "#commands", "#commands"],
    ["docs/usage.md", "https://example.com/a.md", "https://example.com/a.md"],
    ["docs/usage.md", "mailto:me@example.com", "mailto:me@example.com"],
    ["docs/usage.md", "//cdn.example.com/x", "//cdn.example.com/x"],
    ["docs/usage.md", "/docs/install", "/docs/install"],
    ["docs/usage.md", "/elsewhere#x", "/elsewhere#x"],
    // A path that climbs out of the repository is left alone.
    ["docs/usage.md", "../../../etc/passwd", "../../../etc/passwd"],
  ];

  it.each(cases)("%s: %s becomes %s", (from, href, expected) => {
    expect(tinyNav.resolveLink(from, href)).toBe(expected);
  });

  it("keeps a reader in their language, and maps anchors through the host's function", () => {
    const anchorOf = (page: { slug: string }, fragment: string) =>
      `${page.slug || "home"}:${fragment}`;
    expect(tinyNav.resolveLink("docs/usage.md", "config.md#options", "pt-BR")).toBe(
      "/pt/docs/guide/config#options",
    );
    expect(tinyNav.resolveLink("docs/usage.md", "config.md#options", "pt-BR", anchorOf)).toBe(
      "/pt/docs/guide/config#guide/config:options",
    );
    expect(tinyNav.resolveLink("docs/usage.md", "/docs/install#steps", "pt-BR", anchorOf)).toBe(
      "/pt/docs/install#install:steps",
    );
    expect(tinyNav.resolveLink("docs/usage.md", "/docs/install", "pt-BR", anchorOf)).toBe(
      "/pt/docs/install",
    );
    expect(tinyNav.resolveLink("docs/usage.md", "/elsewhere#x", "pt-BR")).toBe("/pt/elsewhere#x");
    expect(tinyNav.resolveLink("docs/usage.md", "/", "pt-BR")).toBe("/pt");
    expect(tinyNav.resolveLink("docs/usage.md", "#x", "pt-BR")).toBe("#x");
  });

  it("is idempotent: a resolved link resolves to itself", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...pages.map((page) => page.file)),
        fc.constantFrom(
          "config.md",
          "../docs/usage.md#x",
          "install.md#a-b",
          "#top",
          "https://x.test/y",
          "src/a.ts",
          "/docs/faq",
        ),
        (from, href) => {
          const once = tinyNav.resolveLink(from, href);
          expect(tinyNav.resolveLink(from, once)).toBe(once);
        },
      ),
    );
  });
});

describe("rewriteLinks", () => {
  it("resolves link destinations outside code, keeping titles and the rest of the line", () => {
    const markdown = [
      'See [Config](config.md#x "The page") and `[a](config.md)` and [b](../content/faq.md).',
      "```md",
      "[c](config.md)",
      "```",
      "~~~",
      "[d](config.md)",
      "~~~",
      "and [e](config.md) again",
    ].join("\n");
    expect(tinyNav.rewriteLinks("docs/usage.md", markdown)).toBe(
      [
        'See [Config](/docs/guide/config#x "The page") and `[a](config.md)` and [b](/docs/faq).',
        "```md",
        "[c](config.md)",
        "```",
        "~~~",
        "[d](config.md)",
        "~~~",
        "and [e](/docs/guide/config) again",
      ].join("\n"),
    );
  });

  it("closes a fence only with marks of its own kind and at least as many", () => {
    const markdown = ["````", "```", "[a](config.md)", "~~~", "````", "[b](config.md)"].join("\n");
    expect(tinyNav.rewriteLinks("docs/usage.md", markdown)).toBe(
      ["````", "```", "[a](config.md)", "~~~", "````", "[b](/docs/guide/config)"].join("\n"),
    );
  });

  it("is idempotent on the pages of the tiny site in the default language", () => {
    for (const page of pages) {
      const markdown = `[x](${page.slug === "" ? "index" : "faq"}.md) [y](#z) [z](config.md "t")`;
      const once = tinyNav.rewriteLinks(page.file, markdown);
      expect(tinyNav.rewriteLinks(page.file, once)).toBe(once);
    }
  });
});

describe("trimSlashes", () => {
  it.each([
    ["", ""],
    ["/", ""],
    ["////", ""],
    ["a", "a"],
    ["/a/", "a"],
    ["//a//b//", "a//b"],
    ["a/b", "a/b"],
    ["\\a\\", "\\a\\"],
  ])("trims %j to %j", (text, expected) => {
    expect(trimSlashes(text)).toBe(expected);
  });

  it("is what the regular expression it replaces did", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[/a\\ ]{0,16}$/), (text) => {
        expect(trimSlashes(text)).toBe(text.replace(/^\/+|\/+$/g, ""));
      }),
      { numRuns: 2000 },
    );
  });

  it("reads a long run of slashes in one pass", () => {
    const started = performance.now();
    trimSlashes(`${"/".repeat(200_000)}a${"/".repeat(200_000)}x${"/".repeat(200_000)}`);
    tinyNav.pageBySlug(`${"/".repeat(200_000)}x`);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("mapLinkDestinations", () => {
  const wrap = (href: string) => `<${href}>`;

  it.each([
    ["[a](b)", "[a](<b>)"],
    ["[a](b) and [c](d)", "[a](<b>) and [c](<d>)"],
    ['[a](b "t")', '[a](<b> "t")'],
    ['[a](b   "t t")', '[a](<b>   "t t")'],
    ['[a](b\t"t")', '[a](<b>\t"t")'],
    ["![i](s.png)", "![i](<s.png>)"],
    ["[a]()", "[a]()"],
    ["[a](b", "[a](b"],
    ['[a](b "t"', '[a](b "t"'],
    ['[a](b "t" x)', '[a](b "t" x)'],
    ["[a](b )", "[a](b )"],
    ["[a](b c)", "[a](b c)"],
    ["](x)](y)", "](<x>)](<y>)"],
    ["](](x)", "](<](x>)"],
    ["no links here", "no links here"],
  ])("maps %j to %j", (text, expected) => {
    expect(mapLinkDestinations(text, wrap)).toBe(expected);
  });

  it("is what the regular expression it replaces did, on lines made of its own pieces", () => {
    const piece = fc.constantFrom(
      "](",
      "[",
      ")",
      "(",
      " ",
      "\t",
      '"',
      "x",
      "#",
      "`",
      "\r",
      "a.md",
      "]",
      "!",
      "\n",
    );
    const old = /(\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g;
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 20 }), (parts) => {
        const text = parts.join("");
        const expected = text.replace(
          old,
          (_all, open: string, href: string, close: string) => `${open}${wrap(href)}${close}`,
        );
        expect(mapLinkDestinations(text, wrap)).toBe(expected);
      }),
      { numRuns: 5000 },
    );
  });

  it("reads a line of openings, quotes and spaces in a single pass", () => {
    const started = performance.now();
    for (const line of [
      "](".repeat(100_000),
      `[a](x${" ".repeat(100_000)}`,
      `[a](x ${'"'.repeat(100_000)}`,
      '[a](x "t" '.repeat(20_000),
      `${"](x ".repeat(50_000)}"`,
      `${"[](".repeat(60_000)})`,
    ]) {
      mapLinkDestinations(line, wrap);
      tinyNav.rewriteLinks("docs/usage.md", line);
    }
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe("the links of the pages themselves", () => {
  it("makes every address a page has, and keeps each on the site it was written for", () => {
    for (const page of pages) {
      const md = `[p](${page.file.split("/").at(-1)})`;
      for (const locale of locales.LOCALES) {
        const resolved = tinyNav.rewriteLinks(page.file, md, locale);
        expect(resolved).toBe(`[p](${tinyNav.docPath(page, locale)})`);
      }
    }
  });
});

describe("assistantUrl and feedbackUrl", () => {
  it("name the page and its address, in the words the engine has by default", () => {
    const claude = new URL(tinyNav.assistantUrl("claude", usage!, "pt-BR"));
    expect(claude.origin + claude.pathname).toBe("https://claude.ai/new");
    expect(claude.searchParams.get("q")).toBe(
      "Read https://tiny.example/pt/docs/guide/usage.md so I can ask questions about it.",
    );
    const chatgpt = new URL(tinyNav.assistantUrl("chatgpt", config!));
    expect(chatgpt.origin).toBe("https://chatgpt.com");
    expect(chatgpt.searchParams.get("hints")).toBe("search");
    expect(chatgpt.searchParams.get("prompt")).toContain(
      "https://tiny.example/docs/guide/config.md",
    );

    const feedback = new URL(tinyNav.feedbackUrl(usage!, "Usage", "pt-BR"));
    expect(feedback.origin + feedback.pathname).toBe("https://git.example/tiny/docs/issues/new");
    expect(feedback.searchParams.get("title")).toBe("Docs: Usage");
    expect(feedback.searchParams.get("labels")).toBe("documentation");
    expect(feedback.searchParams.get("body")).toBe(
      "Page: https://tiny.example/pt/docs/guide/usage\n\nWhat is wrong or missing?\n",
    );
  });

  it("use the words the site gives", () => {
    const worded = createSiteNav(
      defineDocsSite({
        ...tinySite,
        assistantPrompt: (url) => `Lies ${url}`,
        repository: {
          url: "https://git.example/tiny/docs",
          feedbackLabel: "docs-bug",
          feedbackTitle: (title) => `Problem: ${title}`,
          feedbackBody: (url) => `Seite ${url}`,
        },
      }),
    );
    expect(new URL(worded.assistantUrl("claude", faq!)).searchParams.get("q")).toBe(
      "Lies https://tiny.example/docs/faq.md",
    );
    const feedback = new URL(worded.feedbackUrl(faq!, "FAQ"));
    expect(feedback.searchParams.get("title")).toBe("Problem: FAQ");
    expect(feedback.searchParams.get("labels")).toBe("docs-bug");
    expect(feedback.searchParams.get("body")).toBe("Seite https://tiny.example/docs/faq");
    expect(worded.editUrl(faq!)).toBe("https://git.example/tiny/docs/edit/main/content/faq.md");
  });
});
