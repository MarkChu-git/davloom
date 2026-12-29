import { headingsOf } from "@davloom/docs-engine/headings";
import { describe, expect, it } from "vitest";
import { REFERENCE_PATHS } from "../api/spec";
import {
  anchorAcross,
  anchorIn,
  errorCodesHref,
  loadAllSources,
  settledFragment,
  sourceOf,
  titleOf,
} from "./docs";
import {
  DOC_PAGES,
  contentFile,
  docPath,
  editUrl,
  pageBySlug,
  resolveLink,
  rewriteLinks,
} from "./nav";

// The pages' text loads when a page shows it; these read every page's.
await loadAllSources();

// The Chinese pages are translations, written apart from the English ones, so these tests hold
// what a translation must keep: the structure, every piece of code, and every link.

const FENCE = /^(\s{0,3})(`{3,}|~{3,})[^\n]*\n([\s\S]*?)^\s{0,3}\2/gm;
// A fence marked `example` holds Markdown the page shows as what it renders to, so a translation
// writes it in its own language; what it keeps is that the example is there, and how it is marked.
const fences = (text: string) =>
  [...text.matchAll(FENCE)].map((match) => {
    const whole = match[0].trim();
    const opening = whole.split("\n", 1)[0] ?? "";
    return /^\S+\s+(?:\S+\s+)*example(?:\s|$)/.test(opening.replace(/^[`~]+/, ""))
      ? opening
      : whole;
  });
const withoutFences = (text: string) => text.replace(FENCE, "");
const inlineCode = (text: string) =>
  [
    ...withoutFences(text)
      .replace(/\n(?!\n)/g, " ")
      .matchAll(/`[^`\n]+`/g),
  ]
    .map((match) => match[0])
    .toSorted();
const targets = (text: string) =>
  [...withoutFences(text).matchAll(/\]\(([^)\s]+)/g)].map((match) => match[1] ?? "");
const lines = (text: string, test: RegExp) =>
  withoutFences(text)
    .split("\n")
    .filter((line) => test.test(line)).length;

describe.each(DOC_PAGES.map((page) => [page.file, page] as const))("%s in Chinese", (_, page) => {
  const english = sourceOf(page, "en");
  const chinese = sourceOf(page, "zh-CN");

  it("is Chinese, with a title of its own", () => {
    expect(chinese).toMatch(/[一-鿿]/);
    expect(titleOf(page, "zh-CN")).toMatch(/[一-鿿]|Docker/);
    expect(titleOf(page, "en")).not.toBe(titleOf(page, "zh-CN"));
  });

  it("has the headings of the English, level by level", () => {
    expect(headingsOf(chinese).map((heading) => heading.level)).toEqual(
      headingsOf(english).map((heading) => heading.level),
    );
  });

  it("keeps every code block and every inline code as it is", () => {
    expect(fences(chinese)).toEqual(fences(english));
    expect(inlineCode(chinese)).toEqual(inlineCode(english));
  });

  it("links to the same places, and every anchor in the page is a heading of it", () => {
    expect(targets(chinese).filter((target) => !target.startsWith("#"))).toEqual(
      targets(english).filter((target) => !target.startsWith("#")),
    );
    const ids = new Set(headingsOf(chinese).map((heading) => heading.id));
    for (const target of targets(chinese).filter((candidate) => candidate.startsWith("#"))) {
      expect(ids.has(target.slice(1)), target).toBe(true);
    }
  });

  it("has the tables and lists of the English", () => {
    expect(lines(chinese, /^\s*\|/)).toBe(lines(english, /^\s*\|/));
    expect(lines(chinese, /^\s*([-*]|\d+\.)\s/)).toBe(lines(english, /^\s*([-*]|\d+\.)\s/));
  });

  it("links, once resolved, only to pages and anchors that exist in Chinese", () => {
    const resolved = rewriteLinks(page.file, chinese, "zh-CN", anchorIn("zh-CN"));
    for (const target of targets(resolved)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
      const [path = "", fragment] = target.split("#");
      // The API reference is not a page of the documentation, but it is a page in Chinese too.
      if (path.startsWith("/zh/reference")) {
        expect(REFERENCE_PATHS).toContain(path);
        expect(fragment).toBeUndefined();
        continue;
      }
      const linked = DOC_PAGES.find((candidate) => docPath(candidate, "zh-CN") === path);
      expect(linked, target).toBeDefined();
      if (linked !== undefined && fragment !== undefined) {
        const ids = headingsOf(sourceOf(linked, "zh-CN")).map((heading) => heading.id);
        expect(ids, target).toContain(fragment);
      }
    }
  });
});

describe("where a Chinese page is", () => {
  it.each([
    ["apps/site/content/quickstart.md", "apps/site/content/zh-CN/quickstart.md"],
    ["docs/api.md", "apps/site/content/zh-CN/docs/api.md"],
    ["docs/deployment/docker.md", "apps/site/content/zh-CN/docs/deployment/docker.md"],
  ])("%s is read as %s", (file, expected) => {
    expect(contentFile(file, "zh-CN")).toBe(expected);
    expect(contentFile(file, "en")).toBe(file);
  });

  it("is edited on GitHub in its own file", () => {
    const page = pageBySlug("api");
    expect(page).toBeDefined();
    if (page === undefined) return;
    expect(editUrl(page)).toMatch(/\/edit\/main\/docs\/api\.md$/);
    expect(editUrl(page, "zh-CN")).toMatch(
      /\/edit\/main\/apps\/site\/content\/zh-CN\/docs\/api\.md$/,
    );
  });

  it("is a file the site must have, or the build fails", () => {
    expect(() => sourceOf({ ...DOC_PAGES[0]!, file: "docs/none.md" }, "zh-CN")).toThrow(
      /apps\/site\/content\/zh-CN\/docs\/none\.md/,
    );
  });
});

describe("links in Chinese", () => {
  it.each([
    ["/docs/quickstart", "/zh/docs/quickstart"],
    ["/reference", "/zh/reference"],
    ["/", "/zh"],
    ["#a", "#a"],
    ["https://example.com/docs", "https://example.com/docs"],
    ["//example.com", "//example.com"],
  ])("keep a reader on %s in Chinese: %s", (href, expected) => {
    expect(resolveLink("apps/site/content/intro.md", href, "zh-CN")).toBe(expected);
    expect(resolveLink("apps/site/content/intro.md", href, "en")).toBe(href);
  });

  it.each(DOC_PAGES.map((page) => [page.file, page] as const))(
    "carry every heading of %s to the other language and back",
    (_file, page) => {
      const english = headingsOf(sourceOf(page, "en"));
      const chinese = headingsOf(sourceOf(page, "zh-CN"));
      // A translation keeps the headings in the English order, so each one has a partner.
      expect(chinese.length).toBe(english.length);
      for (const [index, heading] of english.entries()) {
        const there = anchorAcross(page, "en", "zh-CN", heading.id);
        expect(there).toBe(chinese[index]?.id);
        expect(anchorAcross(page, "zh-CN", "en", there)).toBe(heading.id);
        expect(anchorAcross(page, "en", "en", heading.id)).toBe(heading.id);
      }
      expect(anchorAcross(page, "en", "zh-CN", "no-such-heading")).toBe("no-such-heading");
    },
  );

  // The language script sends a reader to the other language's page with the fragment unchanged.
  // formal/site Language_anchor: it must name a part of the page they land on, or go.
  describe("settledFragment", () => {
    const docker = pageBySlug("deployment/docker");
    const ids = (locale: "en" | "zh-CN") =>
      new Set(headingsOf(sourceOf(docker!, locale)).map((heading) => heading.id));
    const english = ids("en");
    const chinese = ids("zh-CN");
    const target = [...english].find((id) => id === "behind-a-reverse-proxy") ?? "";

    it("finds the page", () => {
      expect(docker).toBeDefined();
      expect(target).toBe("behind-a-reverse-proxy");
    });

    it("keeps a fragment that the page has", () => {
      expect(settledFragment(docker, "en", target, (id) => english.has(id))).toBe(target);
      const there = anchorAcross(docker!, "en", "zh-CN", target);
      expect(settledFragment(docker, "zh-CN", there, (id) => chinese.has(id))).toBe(there);
    });

    it("turns the other language's anchor into the page's own, both ways", () => {
      const there = anchorAcross(docker!, "en", "zh-CN", target);
      expect(there).not.toBe(target);
      expect(settledFragment(docker, "zh-CN", target, (id) => chinese.has(id))).toBe(there);
      expect(settledFragment(docker, "en", there, (id) => english.has(id))).toBe(target);
    });

    it("drops a fragment that names nothing on the page, and an empty one stays empty", () => {
      expect(settledFragment(docker, "zh-CN", "no-such-heading", (id) => chinese.has(id))).toBe("");
      expect(settledFragment(docker, "en", "", () => false)).toBe("");
    });

    it("drops one that only the page's address knows, on a page that is no part of the documentation", () => {
      expect(settledFragment(undefined, "zh-CN", "responses", () => false)).toBe("");
      expect(settledFragment(undefined, "zh-CN", "responses", (id) => id === "responses")).toBe(
        "responses",
      );
    });
  });

  it("follow a heading that was translated, wherever the link is written", () => {
    const anchorOf = anchorIn("zh-CN");
    const errors = pageBySlug("api");
    expect(errors).toBeDefined();
    if (errors === undefined) return;
    // "错误" keeps its letters in its anchor, as GitHub writes one; it was "section-n" before.
    const unnamed = headingsOf(sourceOf(errors, "zh-CN")).find(
      (heading) => heading.text === "错误",
    );
    expect(unnamed?.id).toBe("错误");
    expect(unnamed?.legacyId).toMatch(/^section(-\d+)?$/);
    expect(anchorOf(errors, "errors")).toBe(unnamed?.id);
    expect(anchorOf(errors, "no-such-heading")).toBe("no-such-heading");
    expect(anchorIn("en")(errors, "errors")).toBe("errors");
    expect(resolveLink("docs/api.md", "/docs/api#errors", "zh-CN", anchorOf)).toBe(
      `/zh/docs/api#${unnamed?.id}`,
    );
    expect(resolveLink("docs/security.md", "api.md#errors", "zh-CN", anchorOf)).toBe(
      `/zh/docs/api#${unnamed?.id}`,
    );
    expect(resolveLink("docs/security.md", "api.md", "zh-CN", anchorOf)).toBe("/zh/docs/api");
    expect(errorCodesHref("zh-CN")).toBe(`/zh/docs/api#${unnamed?.id}`);
    expect(errorCodesHref("en")).toBe("/docs/api#errors");
  });
});
