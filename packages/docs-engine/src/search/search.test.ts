/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import type { DocsSearchResult } from "../chrome/host";
import { headingsOf } from "../markdown/headings";
import { tinyContent, tinyNav } from "../site/fixture";
import {
  buildIndex,
  createDocsFinder,
  searchIndex,
  sectionTexts,
  withoutComponentTags,
  type SearchEntry,
} from "./search";

const index = buildIndex(tinyNav, tinyContent.allSources(), "en");
const portuguese = buildIndex(tinyNav, tinyContent.allSources("pt-BR"), "pt-BR");
const byLabel = (entries: readonly SearchEntry[]) => entries.map((entry) => entry.label);

describe("the search index of the tiny site", () => {
  it("holds every page once, in the order of the sidebar, and each heading below a title", () => {
    expect(index.filter((entry) => entry.kind === "page").map((entry) => entry.id)).toEqual(
      tinyNav.pages.map((page) => tinyNav.docPath(page)),
    );
    expect(index.filter((entry) => entry.kind === "heading").map((entry) => entry.id)).toEqual([
      "/docs#what-it-is",
      "/docs/install#requirements",
      "/docs/install#steps",
      "/docs/guide/usage#commands",
      "/docs/guide/usage#options",
      "/docs/guide/config#options",
      "/docs/faq#is-it-free",
      "/docs/faq#is-it-big",
    ]);
  });

  it("gives each entry its group and its page's words, in the language", () => {
    const first = portuguese.find((entry) => entry.id === "/pt/docs");
    const heading = portuguese.find((entry) => entry.id === "/pt/docs/install#requisitos");
    expect(first).toMatchObject({
      id: "/pt/docs",
      label: "Início",
      detail: "O que é Tinydocs.",
      group: "Começar",
      kind: "page",
    });
    expect(heading).toMatchObject({
      id: "/pt/docs/install#requisitos",
      label: "Requisitos",
      detail: "Instalar",
      group: "Começar",
      kind: "heading",
    });
    expect(index.find((entry) => entry.label === "Usage")?.group).toBe("Guide");
  });

  it("keeps a page's own text apart from the text under its headings", () => {
    const page = index.find((entry) => entry.id === "/docs/install");
    expect(page?.text?.trim()).toBe("");
    const home = index.find((entry) => entry.id === "/docs");
    expect(home?.text?.trim()).toBe("A tiny site. See Install and Usage.");
    const steps = index.find((entry) => entry.id === "/docs/install#steps");
    expect(steps?.text).toContain("bun add tiny");
    expect(steps?.text).toContain("Then read Configuration or the source.");
  });

  it("falls back to the first group's title for a page that no group lists", () => {
    const stray = { slug: "stray", file: "docs/stray.md", label: "Stray", description: "Lost." };
    const entries = buildIndex(tinyNav, [[stray, "# Stray\n\n## Part\n"]], "en");
    expect(entries.map((entry) => entry.group)).toEqual(["Start", "Start"]);
  });
});

describe("searchIndex", () => {
  it("lists the pages for an empty query", () => {
    expect(searchIndex(index, "")).toEqual(index.filter((entry) => entry.kind === "page"));
    expect(searchIndex(index, "   ")).toEqual(searchIndex(index, ""));
  });

  it.each([
    ["install", "Install"],
    ["INSTALL", "Install"],
    ["conf", "Configuration"],
    ["free", "Is it free?"],
    ["bun add", "Steps"],
    ["tiny serve", "Commands"],
  ])("finds %j, with %j among the results", (query, label) => {
    expect(byLabel(searchIndex(index, query))).toContain(label);
  });

  it("puts a page before a heading, and a label that starts with the query first", () => {
    const results = searchIndex(index, "options");
    expect(results.map((entry) => entry.label)).toEqual(["Options", "Options"]);
    const install = searchIndex(index, "install");
    expect(install[0]).toMatchObject({ kind: "page", label: "Install" });
  });

  it("ranks an entry the host adds after a page and before a heading", () => {
    const extra: SearchEntry = {
      id: "/changelog",
      label: "Options changelog",
      detail: "What changed.",
      group: "Changes",
      kind: "extra",
    };
    const labels = byLabel(searchIndex([...index, extra], "options"));
    expect(labels).toEqual(["Options changelog", "Options", "Options"]);
    expect(searchIndex([...index, extra], "").every((entry) => entry.kind === "page")).toBe(true);
  });

  it("finds a page by what its description says, and a section by the words under it", () => {
    expect(byLabel(searchIndex(index, "configure"))).toContain("Configuration");
    const hit = searchIndex(index, "bun add")[0];
    expect(hit?.detail).toBe("Install: bun add tiny Then read Configuration or the sour…");
    expect(searchIndex(index, "requirements bun")[0]?.detail).toBe("Install: Bun.");
  });

  it("returns nothing for a query that matches nothing, never more than 30 results, and needs every word", () => {
    expect(searchIndex(index, "zzzzqqqq")).toEqual([]);
    expect(searchIndex(index, "install zzzzqqqq")).toEqual([]);
    const many: SearchEntry[] = Array.from({ length: 80 }, (_, number) => ({
      id: `/p${number}`,
      label: `Page ${number}`,
      detail: "d",
      group: "g",
      kind: "page",
    }));
    expect(searchIndex(many, "page")).toHaveLength(30);
  });

  it("puts the words around the match in place of the detail of a page", () => {
    const entries: SearchEntry[] = [
      {
        id: "/p",
        label: "Alpha",
        detail: "A page",
        group: "g",
        kind: "page",
        text: "the quick brown fox jumps over the lazy dog while a very long fence line of text goes on and on and on and on and on and on and on",
      },
    ];
    const [hit] = searchIndex(entries, "fence");
    expect(hit?.detail.startsWith("…")).toBe(true);
    expect(hit?.detail.endsWith("…")).toBe(true);
    expect(hit?.detail).toContain("fence");
    expect(searchIndex(entries, "quick")[0]?.detail.startsWith("the quick")).toBe(true);
  });

  it("is stable: the same query gives the same results, and equal scores keep the index's order", () => {
    fc.assert(
      fc.property(fc.constantFrom("o", "t", "in", "a b", "bun", "it", "s", "e e"), (query) => {
        const first = searchIndex(index, query);
        expect(searchIndex(index, query)).toEqual(first);
        // Equal scores keep the order of the index: look at the order the entries have in it.
        const positions = first.map((entry) =>
          index.findIndex((candidate) => candidate.id === entry.id),
        );
        const scored = first.map((entry) => entry.kind);
        for (let at = 1; at < first.length; at++) {
          if (scored[at] === scored[at - 1] && first[at]?.label === first[at - 1]?.label) {
            expect(positions[at]).toBeGreaterThan(positions[at - 1] ?? -1);
          }
        }
      }),
    );
  });

  it("does not reorder what it finds when entries that do not match are added or removed", () => {
    const noise: SearchEntry[] = Array.from({ length: 20 }, (_, number) => ({
      id: `/noise${number}`,
      label: `Zzz ${number}`,
      detail: "qqq",
      group: "g",
      kind: number % 2 === 0 ? "page" : "extra",
    }));
    fc.assert(
      fc.property(
        fc.constantFrom("install", "options", "bun", "free", "tiny"),
        fc.integer({ min: 0, max: 20 }),
        (query, at) => {
          const mixed = [...noise.slice(0, at), ...index, ...noise.slice(at)];
          expect(searchIndex(mixed, query).map((entry) => entry.id)).toEqual(
            searchIndex(index, query).map((entry) => entry.id),
          );
        },
      ),
    );
  });
});

describe("sectionTexts", () => {
  it("splits at the headings and writes each section as plain words", () => {
    const sections = sectionTexts(
      "Lead [link](x) text.\n\n# Title\n\nIntro **bold** and `code`.\n\n## One\n\n- item a\n- item b\n\n```bash\nrun --fast\n## not a heading\n```\n\n### Two\n\n> [!NOTE]\n> :::x\n:::note{title=a}\n| a | b |\n",
    );
    expect(sections.map((section) => section.level)).toEqual([0, 1, 2, 3]);
    expect(sections[0]?.text).toBe("Lead link text.");
    expect(sections[1]?.text).toBe("Intro bold and code .");
    expect(sections[2]?.text).toBe("item a item b run --fast ## not a heading");
    expect(sections[3]?.text).toBe("a b");
  });

  it.each([
    ["see ![alt text](a.png) now", "see alt text now"],
    ["[a](b) [c](d)", "a c"],
    ["[a] (b) and [c]", "[a] (b) and [c]"],
    ["[open and (never closed", "[open and (never closed"],
    ["[a [b](c)", "a [b"],
    ["!![i](j)", "!i"],
    ["1. first", "first"],
    ["> quoted", "quoted"],
  ])("reads the line %j as %j", (line, expected) => {
    expect(sectionTexts(line)[0]?.text).toBe(expected);
  });

  it("starts a section at a heading indented up to three spaces, as headingsOf finds it", () => {
    const markdown = "   ### Indented\n\nbody\n\n```\n```js\n# in code\n```\nafter";
    expect(sectionTexts(markdown)).toEqual([
      { level: 0, text: "" },
      { level: 3, text: "body ```js # in code after" },
    ]);
    expect(headingsOf(markdown).map((heading) => heading.level)).toEqual([3]);
  });

  it("is what the regular expressions it replaces made of a page, on pages made of their own pieces", () => {
    const old = (markdown: string) => {
      const plain = (line: string): string =>
        line
          .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/, "")
          .replace(/^:{3,}.*$/, "")
          .replace(/^\[!\w+\]\s*/, "")
          .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
          .replace(/[`*_|~]/g, " ");
      const sections: { level: number; lines: string[] }[] = [{ level: 0, lines: [] }];
      let fence: string | undefined;
      for (const line of markdown.split("\n")) {
        // Fences as the renderer reads them: any info string of one line opens one, and only a run
        // of as many or more of the same marks, with nothing but spaces or tabs after it, closes it.
        if (fence === undefined) {
          const opening = /^ {0,3}(`{3,}|~{3,})([\s\S]*)$/.exec(line);
          const marks = opening?.[1];
          if (marks !== undefined && !/[\r\u2028\u2029]/.test(opening?.[2] ?? "")) {
            fence = marks;
            continue;
          }
        } else {
          const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line)?.[1];
          if (closing !== undefined && closing[0] === fence[0] && closing.length >= fence.length) {
            fence = undefined;
            continue;
          }
        }
        const heading =
          fence === undefined ? /^ {0,3}(#{1,6})\s+(.+?)(?:\s*[ \t]#+)?\s*$/.exec(line) : null;
        if (heading !== null) sections.push({ level: heading[1]?.length ?? 1, lines: [] });
        else sections.at(-1)?.lines.push(fence === undefined ? plain(line) : line);
      }
      return sections.map(({ level, lines }) => ({
        level,
        text: lines.join(" ").replace(/\s+/g, " ").trim(),
      }));
    };
    const piece = fc.constantFrom(
      "#",
      "## ",
      " ",
      "  ",
      "\t",
      "```",
      "~~~",
      ":::",
      ":::note{title=a}",
      "[",
      "]",
      "(",
      ")",
      "!",
      "-",
      "*",
      ">",
      "1. ",
      "|",
      "`",
      "_",
      "~",
      "a",
      "b c",
      "\r",
      "\n",
      "\n",
      "[!NOTE]",
      "[x](y)",
      "![i](j)",
      "9",
    );
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 22 }), (parts) => {
        const markdown = parts.join("");
        expect(sectionTexts(markdown)).toEqual(old(markdown));
      }),
      { numRuns: 5000 },
    );
  });

  it("reads long lines of marks, brackets and colons in a single pass", () => {
    const started = performance.now();
    for (const line of [
      "[".repeat(100_000),
      "![".repeat(50_000),
      "[a]".repeat(50_000),
      "[a](".repeat(50_000),
      "[a](b".repeat(40_000),
      `[${"]".repeat(100_000)}`,
      `:::${":".repeat(100_000)}\r`,
      `${":".repeat(100_000)}x`,
      `#${" ".repeat(100_000)}x${" ".repeat(100_000)}`,
      `1.${" ".repeat(100_000)}`,
      `[!${"a".repeat(100_000)}`,
    ]) {
      sectionTexts(line);
    }
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

/** The results of a finder that answers at once, as the engine's does. */
const now = (
  answer: Promise<readonly DocsSearchResult[]> | readonly DocsSearchResult[],
): readonly DocsSearchResult[] => {
  if (answer instanceof Promise) throw new TypeError("the finder answered in a promise");
  return answer;
};

describe("createDocsFinder", () => {
  it("answers in the language asked, with results the palette shows, and in the default one for a language it lacks", () => {
    const entries = vi.fn((locale: "en" | "pt-BR") => (locale === "en" ? index : portuguese));
    const ask = createDocsFinder(tinyNav, entries);
    const find = (query: string, locale: string) => now(ask(query, locale));
    expect(find("install", "en")).toEqual([
      expect.objectContaining({ href: "/docs/install", label: "Install", group: "Start" }),
      expect.objectContaining({ href: "/docs", label: "Home" }),
    ]);
    expect(find("instalar", "pt-BR")[0]).toMatchObject({
      href: "/pt/docs/install",
      label: "Instalar",
      group: "Começar",
    });
    expect(find("install", "fr")).toEqual(find("install", "en"));
    expect(find("constructor", "constructor")).toEqual([]);
    expect(Object.keys(find("", "en")[0] ?? {}).toSorted()).toEqual([
      "detail",
      "group",
      "href",
      "label",
    ]);
  });

  it("builds the entries of a language once, when it is first asked", () => {
    const entries = vi.fn((locale: "en" | "pt-BR") => (locale === "en" ? index : portuguese));
    const ask = createDocsFinder(tinyNav, entries);
    const find = (query: string, locale: string) => now(ask(query, locale));
    expect(entries).not.toHaveBeenCalled();
    find("a", "en");
    find("b", "en");
    find("c", "fr");
    expect(entries).toHaveBeenCalledTimes(1);
    find("a", "pt-BR");
    find("b", "pt-BR");
    expect(entries).toHaveBeenCalledTimes(2);
  });
});

describe("withoutComponentTags", () => {
  it.each([
    ["a line with no tag", "Plain text.", "Plain text."],
    ["an opening and a closing tag", "<Callout>Text</Callout>", "  Text  "],
    ["a tag with a title", '<Tab title="macOS">Open it', " macOS Open it"],
    ["a closing tag of its own", "</Tabs>", "  "],
    ["a tag that closes itself", '<Card title="Setup" href="/docs" />', " Setup /docs "],
    [
      "HTML's lower-case tags, which stay",
      "a <br> and <link>x</link>",
      "a <br> and <link>x</link>",
    ],
    ["a < that starts no tag", "1 < 2 and a <-arrow", "1 < 2 and a <-arrow"],
    ["a tag that never closes", "<Callout title", "<Callout title"],
    ["a < at the end", "a <", "a <"],
    ["tags one after another", '<A x="1"><B y="2">z', " 1  2 z"],
    [
      "a type in inline code, which stays",
      "Returns `Promise<Response>`.",
      "Returns `Promise<Response>`.",
    ],
    ["inline code of two backticks", "Use ``a ` <B>`` here", "Use ``a ` <B>`` here"],
    ["a tag outside code beside code", "`<A>` and <Badge>new</Badge>", "`<A>` and   new  "],
    ["a backtick with no partner", "a ` <Callout>b", "a `   b"],
    ["runs of other lengths between", "``x ` <A> ``` y`` <B>", "``x ` <A> ``` y``   "],
    ["code after a run with no partner", "`` <A> `<B>`", "``    `<B>`"],
  ])("handles %s", (_, line, expected) => {
    expect(withoutComponentTags(line)).toBe(expected);
  });

  it("takes time in line with the length of the line", () => {
    const started = performance.now();
    withoutComponentTags("<A ".repeat(50_000));
    withoutComponentTags("<A>".repeat(50_000));
    withoutComponentTags("`".repeat(50_000));
    withoutComponentTags("` `` ".repeat(50_000));
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("gives an MDX page's search the text and titles of its components, not their names", () => {
    const sections = sectionTexts(
      '# Page\n\n<Accordions>\n<Accordion title="Is it free?">\n\nYes.\n\n</Accordion>\n</Accordions>\n',
    );
    expect(sections[1]?.text).toBe("Is it free? Yes.");
  });

  it("finds a type written in inline code on a Markdown page", () => {
    const sections = sectionTexts("# Page\n\nIt returns `Promise<Response>`.\n");
    expect(sections[1]?.text).toContain("Response");
  });
});

describe("searchIndex, past the words as typed", () => {
  const page = (id: string, label: string, text = ""): SearchEntry => ({
    id,
    label,
    detail: "",
    group: "g",
    kind: "page",
    text,
  });

  it.each([
    ["isntall", "Install"],
    ["instlal", "Install"],
    ["requirementz", "Requirements"],
    ["configuring", "Configuration"],
    ["optoins", "Options"],
  ])("finds %j, with %j first", (query, label) => {
    expect(searchIndex(index, query)[0]?.label).toBe(label);
  });

  it("ranks a result with the words as typed before one that needs a typo or another form", () => {
    const entries = [page("/a", "Dcoker notes"), page("/b", "Docker notes"), page("/c", "Dockers")];
    expect(searchIndex(entries, "docker").map((entry) => entry.id)).toEqual(["/b", "/c", "/a"]);
    // "dockers" is "docker" with an ending, one typo from "dcoker": after both as typed and as a form.
    expect(searchIndex(entries, "dockers").map((entry) => entry.id)).toEqual(["/c", "/b", "/a"]);
  });

  it("finds the words of a Chinese query in another order, and each as typed", () => {
    const entries = [
      page("/zh/a", "部署", "放在反向代理之后，再打开端口。"),
      page("/zh/b", "简介"),
    ];
    expect(searchIndex(entries, "代理反向").map((entry) => entry.id)).toEqual(["/zh/a"]);
    expect(searchIndex(entries, "反向代理")[0]?.marks).toEqual(["反向代理"]);
    expect(searchIndex(entries, "代理反向")[0]?.marks?.toSorted()).toEqual(["代理", "反向"]);
    expect(searchIndex(entries, "代理 端口").map((entry) => entry.id)).toEqual(["/zh/a"]);
  });

  it("marks the words it met, as the label, the detail or the text has them", () => {
    expect(searchIndex(index, "bun add")[0]?.marks).toEqual(["bun", "add"]);
    expect(searchIndex(index, "isntall")[0]?.marks).toContain("install");
    expect(searchIndex(index, "")[0]?.marks).toBeUndefined();
  });

  it("marks only words that its result holds, for any query made of the index's words", () => {
    const words = [
      ...new Set(
        index.flatMap((entry) =>
          `${entry.label} ${entry.detail} ${entry.text ?? ""}`.toLowerCase().split(/\W+/),
        ),
      ),
    ].filter((word) => word.length > 1);
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...words), { minLength: 1, maxLength: 3 }),
        fc.nat(),
        (picked, at) => {
          // One word with two letters swapped, as a hurried reader types it.
          const [first = "", ...rest] = picked;
          const i = first.length > 1 ? at % (first.length - 1) : 0;
          const typo =
            first.length > 1
              ? first.slice(0, i) + first[i + 1] + first[i] + first.slice(i + 2)
              : first;
          for (const query of [picked.join(" "), [typo, ...rest].join(" ")]) {
            for (const hit of searchIndex(index, query)) {
              const original = index.find((entry) => entry.id === hit.id);
              const holds =
                `${original?.label} ${original?.detail} ${original?.text ?? ""}`.toLowerCase();
              for (const mark of hit.marks ?? []) expect(holds).toContain(mark);
            }
          }
        },
      ),
    );
  });

  it("finds every page by its label with one typo in a word of five letters or more", () => {
    for (const entry of index.filter((candidate) => candidate.kind === "page")) {
      const word = entry.label.split(" ").find((candidate) => /^[a-z]{5,}$/i.test(candidate));
      if (word === undefined) continue;
      const typo = `${word.slice(0, 2)}${word[3]}${word[2]}${word.slice(4)}`;
      expect(searchIndex(index, typo).map((hit) => hit.id)).toContain(entry.id);
    }
  });
});

describe("createDocsFinder, for a query", () => {
  it("names the page of each result, so the palette lists a page's headings under it", () => {
    const find = createDocsFinder(tinyNav, () => index);
    const results = now(find("options", "en"));
    expect(results.map((result) => result.page)).toEqual(["Usage", "Configuration"]);
    expect(now(find("install", "en"))[0]).toMatchObject({ page: "Install", marks: ["install"] });
    const extra: SearchEntry = {
      id: "/x",
      label: "Options log",
      detail: "",
      group: "G",
      kind: "extra",
    };
    const withExtra = createDocsFinder(tinyNav, () => [...index, extra]);
    expect(now(withExtra("options log", "en"))[0]).not.toHaveProperty("page");
  });
});

describe("searchIndex, ranking a typo", () => {
  it("puts the page whose label the typo is closest to before one that only mentions it", () => {
    const entries: SearchEntry[] = [
      { id: "/setup", label: "Setup guide", detail: "Run it in Docker.", group: "g", kind: "page" },
      { id: "/docker", label: "Docker", detail: "Run the image.", group: "g", kind: "page" },
    ];
    expect(searchIndex(entries, "docekr").map((entry) => entry.id)).toEqual(["/docker", "/setup"]);
    expect(searchIndex(entries, "docker").map((entry) => entry.id)).toEqual(["/docker", "/setup"]);
  });
});

describe("searchIndex, ranking within the typos", () => {
  const page = (id: string, label: string, text = ""): SearchEntry => ({
    id,
    label,
    detail: "",
    group: "g",
    kind: "page",
    text,
  });

  it("puts a label that starts with the word met by a typo before one that holds it later", () => {
    const entries = [
      page("/later", "Run the server"),
      page("/start", "Server setup"),
      page("/text", "Elsewhere", "a server runs here"),
    ];
    expect(searchIndex(entries, "sevrer").map((entry) => entry.id)).toEqual([
      "/start",
      "/later",
      "/text",
    ]);
  });

  it("needs every word, some as typed and some by a typo, and marks both", () => {
    const entries = [page("/a", "Docker setup"), page("/b", "Docker")];
    const [hit, ...rest] = searchIndex(entries, "docker setpu");
    expect(hit?.id).toBe("/a");
    expect(rest).toEqual([]);
    expect(hit?.marks).toEqual(["docker", "setup"]);
  });
});
