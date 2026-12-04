import { expect, test } from "./fixtures";
import { COPY, PAGES, htmlLang, prefix, sideways, withoutZh, type SitePage } from "./site";

// Every page the build wrote, one test per page and per question, so a failure names the page and
// what is wrong with it.

const ORIGIN = "https://davloom.hanyang.app";

/** The address of a page in the other language, and its own. */
const absolute = (page: SitePage, locale: "en" | "zh-CN") =>
  `${ORIGIN}${page.base === "/" ? (locale === "zh-CN" ? "/zh" : "/") : `${prefix(locale)}${page.base}`}`;

const meta = (page: import("@playwright/test").Page, selector: string) =>
  page
    .locator(selector)
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("content")));

for (const site of PAGES) {
  test.describe(site.path, () => {
    test("answers 200 as HTML, with one h1, a title and a description", async ({ page }) => {
      const response = await page.goto(site.path);
      expect(response?.status()).toBe(200);
      expect(response?.headers()["content-type"]).toContain("text/html");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).not.toBeEmpty();
      const title = await page.title();
      expect(title.length).toBeGreaterThan(3);
      expect(title === COPY[site.locale]["meta.title"] || title.endsWith("| Davloom")).toBe(true);
      const [description] = await meta(page, 'meta[name="description"]');
      expect(description?.length ?? 0).toBeGreaterThan(8);
      expect(description?.length ?? 0).toBeLessThan(260);
    });

    test("names its language, its own address and its translations", async ({ page }) => {
      await page.goto(site.path);
      expect(await htmlLang(page)).toBe(site.locale);
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        absolute(site, site.locale),
      );
      const alternates = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((links) =>
          links.map((link) => [link.getAttribute("hreflang"), link.getAttribute("href")]),
        );
      expect(alternates).toEqual([
        ["en", absolute(site, "en")],
        ["zh-CN", absolute(site, "zh-CN")],
        ["x-default", absolute(site, "en")],
      ]);
      expect(await meta(page, 'meta[name="color-scheme"]')).toEqual(["light dark"]);
      expect((await meta(page, 'meta[name="viewport"]'))[0]).toContain("width=device-width");
      await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", "/favicon.svg");
    });

    test("is shared well: Open Graph and Twitter cards in its language", async ({ page }) => {
      await page.goto(site.path);
      const title = await page.title();
      const og = (name: string) => meta(page, `meta[property="${name}"]`);
      expect(await og("og:title")).toEqual([title]);
      expect(await og("og:url")).toEqual([absolute(site, site.locale)]);
      expect(await og("og:type")).toEqual(["website"]);
      expect(await og("og:site_name")).toEqual(["Davloom"]);
      expect(await og("og:locale")).toEqual([site.locale === "zh-CN" ? "zh_CN" : "en_US"]);
      expect(await og("og:locale:alternate")).toEqual([
        site.locale === "zh-CN" ? "en_US" : "zh_CN",
      ]);
      expect(await og("og:image")).toEqual([`${ORIGIN}/og.png`]);
      expect(await og("og:description")).toEqual(await meta(page, 'meta[name="description"]'));
      expect(await meta(page, 'meta[name="twitter:card"]')).toEqual(["summary_large_image"]);
      expect(await meta(page, 'meta[name="twitter:title"]')).toEqual([title]);
      expect(await meta(page, 'meta[name="twitter:image"]')).toEqual([`${ORIGIN}/og.png`]);
      await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    });

    test("has its landmarks, and a skip link that moves to the content", async ({ page }) => {
      await page.goto(site.path);
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(
        page.getByRole("navigation", { name: COPY[site.locale]["brand.name"] }),
      ).toBeVisible();
      await page.keyboard.press("Tab");
      const skip = page.getByTestId("skip-to-content");
      await expect(skip).toBeFocused();
      await expect(skip).toBeVisible();
      await page.keyboard.press("Enter");
      await expect.poll(() => page.url()).toContain("#astryx-app-shell-main");
    });

    test("does not scroll sideways", async ({ page }) => {
      await page.goto(site.path);
      expect(await sideways(page)).toEqual([]);
    });

    test("shows each image with a text alternative, loaded", async ({ page }) => {
      await page.goto(site.path);
      const images = page.locator("img");
      for (let at = 0; at < (await images.count()); at += 1) {
        const image = images.nth(at);
        await image.scrollIntoViewIfNeeded();
        await expect(image).toHaveAttribute("alt", /.{8,}/);
        await expect
          .poll(() =>
            image.evaluate((element) =>
              element instanceof HTMLImageElement ? element.naturalWidth : 0,
            ),
          )
          .toBeGreaterThan(0);
      }
    });

    test("names every link, button and form control", async ({ page }) => {
      await page.goto(site.path);
      const unnamed = await page
        .locator("a[href], button, input, select, textarea, [role=button], [role=link]")
        .evaluateAll((elements) =>
          elements
            .filter((element) => {
              const style = getComputedStyle(element);
              return style.display !== "none" && style.visibility !== "hidden";
            })
            .filter((element) => {
              const labelled = element.getAttribute("aria-labelledby");
              const text = (
                element.getAttribute("aria-label") ??
                (labelled === null
                  ? null
                  : labelled
                      .split(" ")
                      .map((id) => document.getElementById(id)?.textContent ?? "")
                      .join(" ")) ??
                element.textContent ??
                ""
              ).trim();
              return (
                text === "" &&
                element.getAttribute("title") === null &&
                !element.querySelector("img[alt]")
              );
            })
            .map((element) => element.outerHTML.slice(0, 100)),
        );
      expect(unnamed).toEqual([]);
    });

    test("has links that stay on the site in its own language", async ({ page }) => {
      await page.goto(site.path);
      // The language menu is the one place that leads to the other language.
      const hrefs = await page
        .locator("a[href]:not([role=menuitem])")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
      for (const href of hrefs.filter((candidate) => candidate.startsWith("/"))) {
        const inChinese = href === "/zh" || href.startsWith("/zh/");
        expect(inChinese, `${href} on ${site.path}`).toBe(site.locale === "zh-CN");
      }
      expect(withoutZh(site.path)).toBe(site.base);
    });
  });
}
