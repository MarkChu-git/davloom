import { describe, expect, it } from "vitest";
import type { SitePage } from "../site/config";
import { tinyNav, tinySeo } from "../site/fixture";
import { createSeo } from "./seo";

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

describe("sitemap.xml of the tiny site", () => {
  const xml = tinySeo.sitemapXml();

  it("lists every page once in each language, the landing page and the extra page too", () => {
    expect(tinySeo.pages).toEqual([
      "/",
      "/docs",
      "/docs/install",
      "/docs/guide/usage",
      "/docs/guide/config",
      "/docs/faq",
      "/changelog",
    ]);
    const found = locs(xml);
    expect(found).toHaveLength(tinySeo.pages.length * 2);
    expect(new Set(found).size).toBe(found.length);
    expect(found).toContain("https://tiny.example/");
    expect(found).toContain("https://tiny.example/pt");
    expect(found).toContain("https://tiny.example/pt/docs/guide/config");
    expect(found).toContain("https://tiny.example/pt/changelog");
  });

  it.each(["/", "/docs", "/docs/faq", "/changelog"])(
    "names every language's address of %s",
    (path) => {
      const english = `https://tiny.example${path}`;
      const portuguese = `https://tiny.example${path === "/" ? "/pt" : `/pt${path}`}`;
      const entry = xml.split("<url>").find((part) => part.includes(`<loc>${english}</loc>`));
      expect(entry).toContain(`hreflang="en" href="${english}"`);
      expect(entry).toContain(`hreflang="pt-BR" href="${portuguese}"`);
      expect(entry).toContain(`hreflang="x-default" href="${english}"`);
    },
  );

  it("is XML a sitemap reader accepts", () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml.trimEnd().endsWith("</urlset>")).toBe(true);
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;)/);
  });

  it("escapes what XML reads as markup in an address", () => {
    const odd = createSeo(tinyNav, {
      summary: "s",
      full: { title: "t", note: "n" },
      extraPages: ["/a&b<c>"],
    });
    expect(odd.sitemapXml()).toContain("<loc>https://tiny.example/a&amp;b&lt;c&gt;</loc>");
  });

  it("is only the landing page and the documentation when the host adds nothing", () => {
    const plain = createSeo(tinyNav, { summary: "s", full: { title: "t", note: "n" } });
    expect(plain.pages).toEqual(tinySeo.pages.slice(0, -1));
    expect(plain.llmsTxt()).not.toContain("## Changes");
  });
});

describe("llms.txt of the tiny site", () => {
  const text = tinySeo.llmsTxt();

  it("starts with the name and a summary, as llmstxt.org asks", () => {
    expect(text.startsWith("# Tinydocs\n\n> Tinydocs is a tiny documentation site.\n\n")).toBe(
      true,
    );
  });

  it("links every page of the documentation to its Markdown, under its group, in the default language", () => {
    expect(text).toContain(
      "## Start\n\n- [Home](https://tiny.example/docs.md): What Tinydocs is.\n- [Install](https://tiny.example/docs/install.md): How to install.",
    );
    expect(text).toContain(
      "## Guide\n\n- [Usage](https://tiny.example/docs/guide/usage.md): How to use.",
    );
    expect(text).toContain("## More\n\n- [FAQ](https://tiny.example/docs/faq.md)");
    expect(text).not.toContain("/pt");
  });

  it("adds the host's sections after the documentation's and before the optional one", () => {
    const changes = text.indexOf(
      "## Changes\n\n- [Changelog](https://tiny.example/changelog): What changed.",
    );
    expect(changes).toBeGreaterThan(text.indexOf("## More"));
    expect(text.indexOf("## Optional")).toBeGreaterThan(changes);
    expect(
      text.endsWith(
        "## Optional\n\n- [Everything in one text](https://tiny.example/llms-full.txt): all the pages in full.\n",
      ),
    ).toBe(true);
  });
});

describe("llms-full.txt of the tiny site", () => {
  it("holds each page's Markdown trimmed, in the order of the sidebar, under its address", () => {
    const text = tinySeo.llmsFullTxt((page) => `  # ${page.label}\n\nBody of ${page.file}\n\n`);
    expect(
      text.startsWith(
        "# Tinydocs\n\n> Tinydocs is a tiny documentation site.\n\n<!-- https://tiny.example/docs -->\n\n# Home",
      ),
    ).toBe(true);
    let from = 0;
    for (const page of tinyNav.pages) {
      const at = text.indexOf(`Body of ${page.file}`, from);
      expect(at, page.file).toBeGreaterThanOrEqual(from);
      from = at;
    }
    expect(text).toContain("<!-- https://tiny.example/docs/guide/usage -->");
    expect(text.split("\n\n---\n\n")).toHaveLength(tinyNav.pages.length);
    expect(text.endsWith("\n")).toBe(true);
  });
});

/** A page's Markdown: its label as a heading. */
const labelSource = (page: SitePage) => `# ${page.label}`;

describe("llms-full.txt with the host's own parts", () => {
  const withExtras = createSeo(tinyNav, {
    summary: "Tinydocs is a tiny documentation site.",
    full: { title: "Everything in one text", note: "all the pages in full." },
    fullExtras: [
      { path: "/changelog", markdown: () => "\n# Changelog\n\nWhat changed.\n\n" },
      { path: "/api/one", markdown: () => "# One\n\n`GET /one`" },
    ],
  });

  it("puts them after the pages, each trimmed under its address", () => {
    const text = withExtras.llmsFullTxt(labelSource);
    const parts = text.split("\n\n---\n\n");
    expect(parts).toHaveLength(tinyNav.pages.length + 2);
    expect(parts.at(-2)).toBe(
      "<!-- https://tiny.example/changelog -->\n\n# Changelog\n\nWhat changed.",
    );
    expect(parts.at(-1)).toBe("<!-- https://tiny.example/api/one -->\n\n# One\n\n`GET /one`\n");
  });

  it("is the pages alone without them, as before", () => {
    expect(tinySeo.llmsFullTxt(labelSource).split("\n\n---\n\n")).toHaveLength(
      tinyNav.pages.length,
    );
  });
});

describe("robots.txt of the tiny site", () => {
  it("lets every crawler in and says where the sitemap is", () => {
    expect(tinySeo.robotsTxt()).toBe(
      "User-agent: *\nAllow: /\n\nSitemap: https://tiny.example/sitemap.xml\n",
    );
  });
});
