import { createDocsContent, docsPageMeta } from "@davloom/docs-engine/content";
import { buildDocsGraph, buildDocsGraphFromLinks } from "@davloom/docs-engine/graph";
import { headingsOf } from "@davloom/docs-engine/headings";
import { describe, expect, it, vi } from "vitest";
import { LOCALES } from "../i18n/locale";
import { STAY_CHECK_MS } from "./leaving";
import {
  allSources,
  anchorAcross,
  hasSource,
  languageChoices,
  linksOf,
  loadSource,
  sourceOf,
  titleOf,
  withMarkdownFiles,
} from "./docs";
import { contentFile, docPath, DOC_PAGES, nav } from "./nav";

// A page loads only its own text; every page knows the title, the heading anchors and the links of
// every file without it. What it knows must be what the files themselves give.

const PAGES = LOCALES.flatMap((locale) => DOC_PAGES.map((page) => [locale, page] as const));

describe("what every page knows of the documentation without loading its text", () => {
  it("is known before any page's text has loaded", () => {
    for (const [locale, page] of PAGES) {
      expect(hasSource(page, locale), contentFile(page.file, locale)).toBe(false);
      expect(titleOf(page, locale)).not.toBe("");
    }
    expect(buildDocsGraphFromLinks(nav, linksOf, "en").edges.length).toBeGreaterThan(0);
    for (const [locale, page] of PAGES) expect(hasSource(page, locale)).toBe(false);
  });
});

describe("the text of the documentation, loaded page by page", () => {
  it.each(PAGES.map(([locale, page]) => [docPath(page, locale), locale, page] as const))(
    "loads %s, and gives it once loaded",
    async (_, locale, page) => {
      const text = await loadSource(page, locale);
      expect(text).toMatch(/^# \S/);
      expect(hasSource(page, locale)).toBe(true);
      expect(sourceOf(page, locale)).toBe(text);
    },
  );

  it("knew of every file what the file gives, in every language", async () => {
    await Promise.all(PAGES.map(([locale, page]) => loadSource(page, locale)));
    // The same site read from the whole text of every file, as it was read before.
    const whole = createDocsContent(nav, {
      sources: Object.fromEntries(
        PAGES.map(([locale, page]) => [contentFile(page.file, locale), sourceOf(page, locale)]),
      ),
    });
    for (const locale of LOCALES) {
      expect(buildDocsGraphFromLinks(nav, linksOf, locale)).toEqual(
        buildDocsGraph(nav, whole.sourceOf, locale),
      );
      expect(allSources(locale)).toEqual(whole.allSources(locale));
    }
    for (const [locale, page] of PAGES) {
      const text = sourceOf(page, locale);
      expect(titleOf(page, locale)).toBe(whole.titleOf(page, locale));
      expect(linksOf(page, locale)).toEqual(docsPageMeta(text).links);
      for (const heading of headingsOf(text)) {
        for (const to of LOCALES) {
          expect(anchorAcross(page, locale, to, heading.id)).toBe(
            whole.anchorAcross(page, locale, to, heading.id),
          );
          if (heading.legacyId !== undefined) {
            expect(anchorAcross(page, locale, to, heading.legacyId)).toBe(
              whole.anchorAcross(page, locale, to, heading.legacyId),
            );
          }
        }
        expect(languageChoices(docPath(page, locale), heading.id)).toEqual(
          whole.languageChoices(docPath(page, locale), heading.id),
        );
      }
    }
  });
});

describe("a page's text whose script cannot be fetched", () => {
  const failing = { "apps/site/content/quickstart.md": () => Promise.reject(new Error("gone")) };

  it("comes from the page's .md file, which holds the same text", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("# Setup"));
    const [load] = Object.values(withMarkdownFiles(failing));
    await expect(load?.()).resolves.toBe("# Setup");
    expect(fetched).toHaveBeenCalledWith("/docs/quickstart.md");
    fetched.mockRestore();
  });

  it("fails as the script did when the .md file does not come either", async () => {
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("", { status: 503 }));
    const [load] = Object.values(withMarkdownFiles(failing));
    await expect(load?.()).rejects.toThrow("gone");
    fetched.mockRestore();
  });

  it("is not asked for when the script failed because the page is going away", async () => {
    vi.useFakeTimers();
    const fetched = vi.spyOn(globalThis, "fetch");
    const [load] = Object.values(
      withMarkdownFiles({
        "apps/site/content/quickstart.md": () => {
          // The browser starts to leave, and cancels the script on its way out.
          window.dispatchEvent(new Event("beforeunload"));
          return Promise.reject(new Error("cancelled"));
        },
      }),
    );
    const loaded = load?.();
    const failed = expect(loaded).rejects.toThrow("cancelled");
    // The next page comes in, and this one is hidden for good.
    window.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(STAY_CHECK_MS);
    await failed;
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
    window.dispatchEvent(new Event("pageshow"));
    vi.useRealTimers();
  });

  it("comes after a moment when the browser started to leave but the page stayed", async () => {
    vi.useFakeTimers();
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("# Setup"));
    const [load] = Object.values(
      withMarkdownFiles({
        "apps/site/content/quickstart.md": () => {
          // A link that downloads a file: the browser starts to leave, then stays.
          window.dispatchEvent(new Event("beforeunload"));
          return Promise.reject(new Error("gone"));
        },
      }),
    );
    const loaded = load?.();
    await vi.advanceTimersByTimeAsync(STAY_CHECK_MS - 1);
    expect(fetched).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(loaded).resolves.toBe("# Setup");
    expect(fetched).toHaveBeenCalledWith("/docs/quickstart.md");
    fetched.mockRestore();
    vi.useRealTimers();
  });

  it("fails as the script did for a file that has no page", async () => {
    const [load] = Object.values(
      withMarkdownFiles({ "docs/none.md": () => Promise.reject(new Error("gone")) }),
    );
    await expect(load?.()).rejects.toThrow("gone");
  });
});
