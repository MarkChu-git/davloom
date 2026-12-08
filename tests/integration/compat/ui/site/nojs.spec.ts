import { expect, test } from "./fixtures";
import { COPY, PAGES, SAMPLE, isDark, pageAt } from "./site";

// The prerendered pages without a script: a crawler that does not run one, a browser that blocks
// it, a page before its code has arrived. What a person reads and follows has to be there.

// Without a script the browser refuses the module preloads the page lists, and says so.
test.use({ javaScriptEnabled: false, expected: { ignore: [/^requestfailed: .* csp$/] } });
const NOT_FOUND = [/^HTTP 404: /, /^console\.error: Failed to load resource: .* status of 404/];

test.describe("without JavaScript", () => {
  for (const entry of SAMPLE) {
    test(`${entry.path} is readable`, async ({ page }) => {
      await page.goto(entry.path, { waitUntil: "load" });
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      expect(((await heading.innerText()) ?? "").trim().length).toBeGreaterThanOrEqual(2);
      expect((await page.locator("body").innerText()).length).toBeGreaterThan(300);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
    });
  }

  for (const entry of PAGES.filter((candidate) => candidate.kind === "docs")) {
    test(`${entry.path} holds its whole text`, async ({ page }) => {
      await page.goto(entry.path, { waitUntil: "load" });
      expect((await page.getByRole("main").innerText()).length).toBeGreaterThan(200);
      expect(await page.getByRole("main").getByRole("heading").count()).toBeGreaterThan(0);
    });
  }

  test("the links of the bar and the sidebar are real links", async ({ page }) => {
    await page.goto("/docs/quickstart", { waitUntil: "load" });
    // The page's own breadcrumb has a "Documentation" link too: the bar's is the one in the bar.
    await expect(
      page
        .getByRole("navigation", { name: "Davloom" })
        .getByRole("link", { name: "Documentation", exact: true }),
    ).toHaveAttribute("href", "/docs");
    await expect(page.getByRole("link", { name: "API reference", exact: true })).toHaveAttribute(
      "href",
      "/reference",
    );
    const sidebar = page.getByRole("navigation", { name: "Documentation" }).first();
    expect(await sidebar.getByRole("link").count()).toBeGreaterThanOrEqual(11);
    await sidebar.getByRole("link", { name: "Docker", exact: true }).click();
    await expect(page).toHaveURL("/docs/deployment/docker");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Self-host with Docker");
  });

  test("the language is the page's own, and each page links to the other one", async ({ page }) => {
    await page.goto("/zh/docs/quickstart", { waitUntil: "load" });
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/部署指南/);
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute(
      "href",
      "https://davloom.hanyang.app/docs/quickstart",
    );
  });

  test("the buttons of the landing page lead on", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    const main = page.getByRole("main");
    await expect(
      main.getByRole("link", { name: COPY.en["landing.getStarted"], exact: true }),
    ).toHaveAttribute("href", "/docs/quickstart");
    await main.getByRole("link", { name: COPY.en["landing.getStarted"], exact: true }).click();
    await expect(page).toHaveURL("/docs/quickstart");
  });

  for (const scheme of ["light", "dark"] as const) {
    test.describe(`in a ${scheme} browser`, () => {
      test.use({ colorScheme: scheme });
      test("follows the browser's color scheme with no script", async ({ page }) => {
        await page.goto(pageAt("en", "/docs").path, { waitUntil: "load" });
        expect(await isDark(page)).toBe(scheme === "dark");
      });
      test("shows the picture of the landing page that fits the scheme", async ({ page }) => {
        await page.goto("/", { waitUntil: "load" });
        const src = await page
          .getByRole("img", { name: COPY.en["landing.filesAlt"] })
          .evaluate((image: HTMLImageElement) => image.currentSrc);
        expect(src).toContain(`files-${scheme}`);
      });
    });
  }

  test.describe("the 404 page", () => {
    test.use({ expected: { ignore: [/^requestfailed: .* csp$/, ...NOT_FOUND] } });
    test("is readable", async ({ page }) => {
      const response = await page.goto("/no-such-page", { waitUntil: "load" });
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(COPY.en["notFound.title"]);
      await expect(page.getByRole("link", { name: COPY.en["notFound.home"] })).toHaveAttribute(
        "href",
        "/",
      );
    });
  });

  test("a code block holds its text", async ({ page }) => {
    await page.goto("/docs/deployment/docker", { waitUntil: "load" });
    await expect(page.locator("pre code").first()).toContainText("DAVLOOM_SECRET");
  });
});
