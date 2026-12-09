import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { siteFiles } from "../build/files";
import { buildIndex, createDocsFinder } from "../search/search";
import {
  TINY_SOURCES,
  tinyContent,
  tinyHead,
  tinyNav,
  tinySeo,
  tinySite,
  type TinyLocale,
} from "./fixture";

// The engine is given a description and Markdown and nothing else, so a site that names nothing of
// Davloom must produce nothing that names it: every output of every factory is checked for it.

const NAMES_DAVLOOM = /davloom/i;

const everything = async (): Promise<string> => {
  const files = await siteFiles({
    nav: tinyNav,
    seo: tinySeo,
    root: "/unused",
    read: (file) => TINY_SOURCES[file] ?? "",
  });
  const locales: readonly TinyLocale[] = tinyNav.locales.LOCALES;
  const find = createDocsFinder(tinyNav, (locale) =>
    buildIndex(tinyNav, tinyContent.allSources(locale), locale),
  );
  const parts: unknown[] = [
    files,
    tinyNav.groups,
    tinyNav.pages.map((page) => locales.map((locale) => tinyNav.pageText(page, locale))),
    tinyNav.pages.map((page) =>
      locales.map((locale) => [
        tinyNav.neighbours(page),
        tinyNav.groupOf(page),
        tinyNav.docPath(page, locale),
        tinyNav.markdownPath(page, locale),
        tinyNav.editUrl(page, locale),
        tinyNav.feedbackUrl(page, page.label, locale),
        tinyNav.assistantUrl("claude", page, locale),
        tinyHead.languageLinks(tinyNav.basePath(page), locale),
        tinyHead.pageMeta(
          { title: page.label, description: page.description, path: tinyNav.basePath(page) },
          locale,
        ),
      ]),
    ),
    locales.map((locale) => [tinyContent.allSources(locale), find("a", locale), find("o", locale)]),
    tinyNav.locales.LANGUAGE_SCRIPT,
    tinyHead.shareImage,
  ];
  return JSON.stringify(parts);
};

describe("a site built from a description and Markdown alone", () => {
  it("names nothing of Davloom in anything the engine produces", async () => {
    const text = await everything();
    expect(text.length).toBeGreaterThan(5000);
    expect(text).not.toMatch(NAMES_DAVLOOM);
    expect(text).toContain("Tinydocs");
    expect(text).toContain("tiny.example");
  });

  it("names nothing of Davloom in the engine modules that read a description", () => {
    for (const file of [
      "config.ts",
      "head.ts",
      "index.ts",
      "nav.ts",
      "../content/content.ts",
      "../search/search.ts",
      "../seo/seo.ts",
      "../build/files.ts",
    ]) {
      const text = readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
      expect(text, file).not.toMatch(NAMES_DAVLOOM);
    }
  });

  it("serves every page of both languages at its own address", () => {
    const addresses = tinyNav.pages.flatMap((page) =>
      tinyNav.locales.LOCALES.map((locale) => tinyNav.docPath(page, locale)),
    );
    expect(new Set(addresses).size).toBe(
      tinySite.groups.flatMap((group) => group.pages).length * 2,
    );
    expect(addresses).toContain("/pt/docs/guide/usage");
  });
});
