import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "./fixtures";
import { readPage } from "./html";
import { COPY, DIST, PAGES, type SitePage } from "./site";

// What search engines, link previews and crawlers get: the files the site ships, the head of every
// page, and the answers the host gives.

const SITE = "https://davloom.hanyang.app";

test.describe("robots.txt", () => {
  test("lets every crawler in and names the sitemap", async ({ request }) => {
    const response = await request.get("/robots.txt");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^text\/plain/);
    const text = await response.text();
    expect(text).toMatch(/^User-agent: \*$/m);
    expect(text).toMatch(/^Allow: \/$/m);
    expect(text).not.toMatch(/^Disallow: \/\s*$/m);
    expect(text).toContain(`Sitemap: ${SITE}/sitemap.xml`);
  });
});

test.describe("sitemap.xml", () => {
  test("lists each page once, at its own address, with its other language", async ({ request }) => {
    const response = await request.get("/sitemap.xml");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/xml/);
    const xml = await response.text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? "");
    expect(new Set(locs).size).toBe(locs.length);
    expect(locs.toSorted()).toEqual(
      PAGES.map((page) => (page.path === "/" ? `${SITE}/` : `${SITE}${page.path}`)).toSorted(),
    );
    expect(xml).not.toContain("/404");
    for (const block of xml.split("<url>").slice(1)) {
      expect(block).toContain('hreflang="en"');
      expect(block).toContain('hreflang="zh-CN"');
      expect(block).toContain('hreflang="x-default"');
    }
  });
});

test.describe("llms.txt", () => {
  test("describes the site and links the pages, as llmstxt.org asks", async ({ request }) => {
    const response = await request.get("/llms.txt");
    expect(response.status()).toBe(200);
    const text = await response.text();
    expect(text).toMatch(/^# Davloom\n\n> .+/);
    const links = [...text.matchAll(/\]\((https:[^)]+)\)/g)].map((match) => match[1] ?? "");
    expect(links.length).toBeGreaterThan(10);
    for (const link of links) {
      const path = link.replace(SITE, "").replace(/\.md$/, "") || "/";
      if (link.endsWith(".txt")) continue;
      expect(
        PAGES.some((page) => page.path === path),
        link,
      ).toBe(true);
    }
  });

  test("llms-full.txt holds every English page of the documentation", async ({ request }) => {
    const response = await request.get("/llms-full.txt");
    expect(response.status()).toBe(200);
    const text = await response.text();
    for (const page of PAGES.filter((p) => p.locale === "en" && p.kind === "docs")) {
      expect(text, page.path).toContain(`${SITE}${page.path}`);
    }
    // The English pages: none of the Chinese ones, whose address is under /zh.
    expect(text).not.toContain(`${SITE}/zh`);
  });
});

test.describe("the sharing card", () => {
  test("og.png is a 1200 by 630 picture", async ({ request }) => {
    const response = await request.get("/og.png");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toBe("image/png");
    const bytes = await response.body();
    // A PNG starts with its signature and the IHDR chunk, which holds the width and the height.
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(bytes.length).toBeLessThan(600 * 1024);
  });

  test("the favicon is an SVG", async ({ request }) => {
    const response = await request.get("/favicon.svg");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/svg/);
    expect(await response.text()).toContain("<svg");
  });
});

test.describe("an address with no page", () => {
  for (const [path, locale] of [
    ["/no-such-page", "en"],
    ["/docs/no-such-page", "en"],
    ["/reference/no-such-operation", "en"],
    ["/fr/docs", "en"],
    ["/zh/no-such-page", "zh-CN"],
    ["/zh/docs/no-such-page", "zh-CN"],
    ["/zh/reference/no-such-operation", "zh-CN"],
  ] as const) {
    test(`${path} answers 404 with the page in ${locale}`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(404);
      expect(response.headers()["content-type"]).toMatch(/^text\/html/);
      const html = await response.text();
      expect(html).toContain(`lang="${locale}"`);
      expect(html).toContain(COPY[locale]["notFound.title"]);
    });
  }

  test("a file that is not there is a 404 too, not a page", async ({ request }) => {
    expect((await request.get("/assets/nothing.js")).status()).toBe(404);
  });
});

test.describe("what the host says", () => {
  test("files under /assets/ are kept a year and never revalidated", async ({ page, request }) => {
    await page.goto("/");
    const asset = await page.locator('link[rel="stylesheet"]').first().getAttribute("href");
    expect(asset).toMatch(/^\/assets\//);
    const response = await request.get(asset ?? "");
    expect(response.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  test("a page is checked again on each visit", async ({ request }) => {
    for (const path of ["/", "/docs", "/zh"]) {
      const cache = (await request.get(path)).headers()["cache-control"] ?? "";
      expect(cache, path).not.toMatch(/immutable|max-age=[1-9]\d{4,}/);
    }
  });

  test("text is compressed", async ({ request }) => {
    for (const path of ["/", "/docs/deployment/docker", "/sitemap.xml"]) {
      const response = await request.get(path, { headers: { "accept-encoding": "gzip, br" } });
      expect(["gzip", "br"], path).toContain(response.headers()["content-encoding"] ?? "");
    }
  });

  test("answers a HEAD request, and refuses to write", async ({ request }) => {
    expect((await request.head("/docs")).status()).toBe(200);
    const post = await request.post("/docs", { data: "x" });
    expect([404, 405]).toContain(post.status());
  });

  test("serves a page with and without .html, and not twice", async ({ request }) => {
    const bare = await request.get("/docs/quickstart", { maxRedirects: 0 });
    expect(bare.status()).toBe(200);
    const withExtension = await request.get("/docs/quickstart.html", { maxRedirects: 0 });
    // The address with .html is sent to the one without, so a page has one address.
    expect([307, 308]).toContain(withExtension.status());
  });
});

const META = (page: import("@playwright/test").Page, selector: string) =>
  page.locator(selector).getAttribute("content");

test.describe("the head of a page", () => {
  // Each test runs in a worker of its own, so one test reads every title from the files.
  test("gives no two pages of a language the same title", () => {
    const owner = new Map<string, string>();
    for (const entry of PAGES) {
      const file = resolve(DIST, entry.path === "/" ? "index.html" : `${entry.path.slice(1)}.html`);
      const title = /<title[^>]*>([^<]*)<\/title>/.exec(readFileSync(file, "utf8"))?.[1] ?? "";
      const key = `${entry.locale} ${title}`;
      expect(
        owner.get(key),
        `${entry.path} has the title of ${owner.get(key)}: ${title}`,
      ).toBeUndefined();
      owner.set(key, entry.path);
    }
    expect(owner.size).toBe(PAGES.length);
  });

  for (const entry of PAGES) {
    test(`${entry.path} names itself and says what it is`, async ({ page }) => {
      await page.goto(entry.path);
      const url = entry.path === "/" ? `${SITE}/` : `${SITE}${entry.path}`;
      const title = await page.title();
      expect(title.length, "a title").toBeGreaterThan(5);
      expect(title.length, "a title").toBeLessThanOrEqual(70);
      const description = (await META(page, 'meta[name="description"]')) ?? "";
      // A Chinese sentence says as much in fewer characters.
      expect(description.length, "a description").toBeGreaterThanOrEqual(
        entry.locale === "en" ? 20 : 12,
      );
      expect(description.length, "a description").toBeLessThanOrEqual(220);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", url);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", url);
      expect(await META(page, 'meta[property="og:title"]')).toBe(title);
      expect(await META(page, 'meta[property="og:description"]')).toBe(description);
      expect(await META(page, 'meta[name="twitter:title"]')).toBe(title);
      expect(await META(page, 'meta[name="twitter:description"]')).toBe(description);
      expect(await META(page, 'meta[property="og:image"]')).toBe(`${SITE}/og.png`);
      expect(await META(page, 'meta[name="twitter:image"]')).toBe(`${SITE}/og.png`);
      expect(await META(page, 'meta[name="twitter:card"]')).toBe("summary_large_image");
      expect(await META(page, 'meta[property="og:locale"]')).toBe(
        entry.locale === "en" ? "en_US" : "zh_CN",
      );
      expect(await page.locator('meta[name="robots"]').count()).toBe(0);
      await expect(page.locator("html")).toHaveAttribute("lang", entry.locale);
      expect(await page.locator("head > title").count()).toBe(1);
      expect(await page.locator('link[rel="canonical"]').count()).toBe(1);
    });
  }

  // One test for each Chinese page, reading its HTML alone: a failure names the page, and none of
  // them waits for a browser to load every other page.
  const chinese: SitePage[] = PAGES.filter((entry) => entry.locale === "zh-CN");
  for (const entry of chinese) {
    test(`${entry.path} has a Chinese title and description`, async ({ request }) => {
      const { title, description } = await readPage(request, entry.path, (document) => ({
        title: document.title,
        description:
          document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
      }));
      expect(title, entry.path).toMatch(/[一-鿿]/);
      expect(description, entry.path).toMatch(/[一-鿿]/);
    });
  }

  test("a page is not a duplicate of its other language: the descriptions differ", async ({
    page,
  }) => {
    await page.goto("/docs/quickstart");
    const english = await META(page, 'meta[name="description"]');
    await page.goto("/zh/docs/quickstart");
    expect(await META(page, 'meta[name="description"]')).not.toBe(english);
  });
});
