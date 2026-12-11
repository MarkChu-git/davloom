import { describe, expect, it } from "vitest";
import { OPERATIONS, referencePath } from "../api/spec";
import { DOC_GROUPS, DOC_PAGES, SITE_URL } from "./nav";
import { SITE_PAGES, llmsFullTxt, llmsTxt, sitemapXml } from "./seo";

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

describe("sitemap.xml", () => {
  const xml = sitemapXml();

  it("lists every page once in each language", () => {
    // The landing page, the documentation, the map of its links, the API reference and its operations.
    expect(SITE_PAGES).toHaveLength(1 + DOC_PAGES.length + 1 + 1 + OPERATIONS.length);
    const found = locs(xml);
    expect(found).toHaveLength(SITE_PAGES.length * 2);
    expect(new Set(found).size).toBe(found.length);
    expect(found).toContain(`${SITE_URL}/`);
    expect(found).toContain(`${SITE_URL}/docs/graph`);
    expect(found).toContain(`${SITE_URL}/zh/docs/graph`);
    expect(found).toContain(`${SITE_URL}/zh`);
    expect(found).toContain(`${SITE_URL}/zh/docs/quickstart`);
    expect(found).toContain(`${SITE_URL}/reference/get-keys`);
  });

  it.each(SITE_PAGES)("names every language's address of %s", (path) => {
    const english = `${SITE_URL}${path === "/" ? "/" : path}`;
    const chinese = `${SITE_URL}${path === "/" ? "/zh" : `/zh${path}`}`;
    const entry = xml.split("<url>").find((part) => part.includes(`<loc>${english}</loc>`));
    expect(entry).toBeDefined();
    expect(entry).toContain(`hreflang="en" href="${english}"`);
    expect(entry).toContain(`hreflang="zh-CN" href="${chinese}"`);
    expect(entry).toContain(`hreflang="x-default" href="${english}"`);
  });

  it("is XML a sitemap reader accepts", () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml.trimEnd().endsWith("</urlset>")).toBe(true);
    // A sitemap holds at most 50,000 addresses and 50 MB.
    expect(locs(xml).length).toBeLessThan(50_000);
    expect(new TextEncoder().encode(xml).length).toBeLessThan(50_000_000);
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;)/);
  });
});

describe("llms.txt", () => {
  const text = llmsTxt();

  it("starts with the name and a summary, as llmstxt.org asks", () => {
    expect(text.startsWith("# Davloom\n\n> ")).toBe(true);
  });

  it("links every page of the documentation and of the API reference, in English", () => {
    for (const page of DOC_PAGES) expect(text).toContain(`[${page.label}](${SITE_URL}/docs`);
    for (const group of DOC_GROUPS) expect(text).toContain(`## ${group.title}`);
    for (const operation of OPERATIONS) {
      expect(text).toContain(
        `(${SITE_URL}/reference/${operation.slug}): ${operation.method} ${operation.path}`,
      );
    }
    expect(text).toContain(`${SITE_URL}/llms-full.txt`);
    expect(text).not.toContain("/zh");
  });
});

describe("llms-full.txt", () => {
  it("holds each page's Markdown, in the order of the sidebar, under its address", () => {
    const text = llmsFullTxt((page) => `# ${page.label}\n\nBody of ${page.file}`);
    let from = 0;
    for (const page of DOC_PAGES) {
      const at = text.indexOf(`Body of ${page.file}`, from);
      expect(at, page.file).toBeGreaterThanOrEqual(from);
      from = at;
    }
    expect(text).toContain(`<!-- ${SITE_URL}/docs/quickstart -->`);
    expect(text.startsWith("# Davloom\n\n> ")).toBe(true);
  });
});

describe("llms-full.txt, after the pages", () => {
  const text = llmsFullTxt((page) => `# ${page.label}`);

  it("holds every operation of the API under its address, with its request line", () => {
    let from = text.indexOf(`<!-- ${SITE_URL}${referencePath(OPERATIONS[0]!)} -->`);
    expect(from).toBeGreaterThan(0);
    for (const operation of OPERATIONS) {
      const at = text.indexOf(`<!-- ${SITE_URL}${referencePath(operation)} -->`, from);
      expect(at, operation.id).toBeGreaterThanOrEqual(from);
      expect(text.slice(at)).toContain(`\`${operation.method} ${operation.path}\``);
      from = at;
    }
  });
});
