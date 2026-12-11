import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { PAGES, SAMPLE } from "./site";

// What a visit costs: no shifting of the layout, nothing fetched from another site, the fonts a
// page needs and no others, and the weight of what it downloads.

const layoutShift = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((done) => {
        let total = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            // LayoutShift entries carry a value and whether input caused them; the DOM types lack it.
            if (Reflect.get(entry, "hadRecentInput") !== true) {
              total += Number(Reflect.get(entry, "value"));
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => done(total), 1500);
      }),
  );

/** What a page fetched, by address, with the size it came in. */
const fetched = async (page: Page, path: string) => {
  const reading: Promise<void>[] = [];
  const files: { url: string; type: string; bytes: number }[] = [];
  page.on("response", (response) => {
    // The page may be idle before the last body is read: every read is awaited below.
    reading.push(
      // A redirect has no body to read; a failed read of any other answer fails the test.
      (response.status() >= 300 && response.status() < 400
        ? Promise.resolve(Buffer.alloc(0))
        : response.body()
      ).then((body) => {
        files.push({
          url: new URL(response.url()).pathname,
          type: response.headers()["content-type"] ?? "",
          bytes: body.length,
        });
      }),
    );
  });
  await page.goto(path, { waitUntil: "networkidle" });
  await Promise.all(reading);
  return files;
};

test.describe("the layout does not shift while the page loads", () => {
  for (const entry of SAMPLE) {
    test(entry.path, async ({ page }) => {
      await page.goto(entry.path);
      expect(await layoutShift(page)).toBeLessThan(0.02);
    });
  }

  // The browser paints a long page before it has read all of it, and the column beside the text
  // (the sections of a page, the examples of an operation) comes after the text. The text must be
  // as wide without that column as with it, or it narrows when the column arrives and moves. Each
  // window is one where the column shows but leaves the text less than its widest.
  for (const [path, width] of [
    ["/docs", 1280],
    ["/zh/docs/quickstart", 1280],
    ["/docs/writing/mdx", 1280],
    ["/reference/post-keys", 1440],
  ] as const) {
    test(`the text is as wide before the column beside it is read: ${path}`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width, height: 900 },
      });
      const page = await context.newPage();
      await page.goto(path);
      const widths = await page.evaluate(() => {
        let text: Element | null = document.querySelector("h1");
        while (
          text?.parentElement &&
          getComputedStyle(text.parentElement).flexDirection !== "row"
        ) {
          text = text.parentElement;
        }
        const column = text?.nextElementSibling;
        if (!text || !(column instanceof HTMLElement)) return null;
        const before = text.getBoundingClientRect().width;
        column.remove();
        return { before, after: text.getBoundingClientRect().width };
      });
      await context.close();
      expect(widths, "a column beside the text").not.toBeNull();
      expect(widths?.after).toBe(widths?.before);
    });
  }

  test("on a phone, on the landing page and a page of the documentation", async ({ browser }) => {
    for (const path of ["/", "/docs/deployment/docker", "/zh", "/zh/reference/post-keys"]) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 800 },
        hasTouch: true,
      });
      const page = await context.newPage();
      await page.goto(path);
      expect(await layoutShift(page), path).toBeLessThan(0.02);
      await context.close();
    }
  });
});

test.describe("what a page fetches", () => {
  test("is from the site alone, but for the Deploy to Cloudflare button's picture", async ({
    page,
    external,
  }) => {
    for (const entry of SAMPLE) {
      await page.goto(entry.path);
    }
    for (const url of external) {
      expect(url, "a request to another site").toMatch(
        /^https:\/\/deploy\.workers\.cloudflare\.com\/button/,
      );
    }
  });

  // One test for each English page, so each has a budget of its own and a failure names the page.
  for (const entry of PAGES.filter(
    (candidate) => candidate.locale === "en" && candidate.kind !== "endpoint",
  )) {
    test(`asks for no Chinese font on the English page ${entry.path}`, async ({ page }) => {
      const files = await fetched(page, entry.path);
      expect(
        files.filter((file) => /noto|zh-[A-Za-z0-9_-]+\.css/i.test(file.url)),
        entry.path,
      ).toEqual([]);
    });
  }

  test("asks for a Chinese font on a Chinese page", async ({ page }) => {
    const chinese = await fetched(page, "/zh/docs/quickstart");
    expect(chinese.some((file) => /zh-[A-Za-z0-9_-]+\.css$/.test(file.url))).toBe(true);
  });

  test("on a Chinese page, fetches the Chinese slices the text needs, not all of them", async ({
    page,
  }) => {
    const files = await fetched(page, "/zh/docs/quickstart");
    const slices = files.filter((file) => /noto-sans-sc.*\.woff2$/.test(file.url));
    expect(slices.length).toBeGreaterThan(0);
    expect(slices.length).toBeLessThan(40);
    const total = slices.reduce((sum, file) => sum + file.bytes, 0);
    expect(total).toBeLessThan(1_500_000);
  });

  test("on the landing page, weighs what a phone can bear", async ({ page }) => {
    const files = await fetched(page, "/");
    const script = files
      .filter((file) => /javascript/.test(file.type))
      .reduce((sum, file) => sum + file.bytes, 0);
    const style = files
      .filter((file) => /css/.test(file.type))
      .reduce((sum, file) => sum + file.bytes, 0);
    const fonts = files.filter((file) => /woff2?/.test(file.type) || file.url.endsWith(".woff2"));
    // Uncompressed sizes, as the browser reads them after decoding.
    expect(script, "JavaScript").toBeLessThan(2_000_000);
    expect(style, "CSS").toBeLessThan(600_000);
    expect(fonts.length, "font files").toBeLessThanOrEqual(6);
  });

  test("never fetches a source map or a file the page does not use", async ({ page }) => {
    const files = await fetched(page, "/docs");
    expect(files.filter((file) => file.url.endsWith(".map"))).toEqual([]);
    expect(files.every((file) => file.bytes > 0 || file.url === "/favicon.svg")).toBe(true);
  });

  test("images state their size, so the page keeps its place while they load", async ({ page }) => {
    for (const entry of SAMPLE) {
      await page.goto(entry.path);
      const missing = await page
        .locator("img")
        .evaluateAll((images) =>
          images
            .filter((image) => !image.getAttribute("width") || !image.getAttribute("height"))
            .map((image) => image.getAttribute("src")),
        );
      expect(missing, entry.path).toEqual([]);
    }
  });
});

test.describe("a page is interactive soon", () => {
  test("the top bar answers a click right after the page has loaded", async ({ page }) => {
    for (const entry of SAMPLE) {
      const started = Date.now();
      await page.goto(entry.path);
      await page.getByRole("button", { name: /Search|搜索/ }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(Date.now() - started, entry.path).toBeLessThan(8000);
    }
  });

  test("the largest paint comes soon, and the page scripts do not block it for long", async ({
    page,
  }) => {
    await page.goto("/");
    const lcp = await page.evaluate(
      () =>
        new Promise<number>((done) => {
          new PerformanceObserver((list) => {
            const last = list.getEntries().at(-1);
            if (last) done(last.startTime);
          }).observe({ type: "largest-contentful-paint", buffered: true });
        }),
    );
    expect(lcp).toBeLessThan(3000);
    const blocking = await page.evaluate(() =>
      performance
        .getEntriesByType("long-animation-frame")
        .reduce((sum, entry) => sum + Number(Reflect.get(entry, "blockingDuration")), 0),
    );
    expect(blocking).toBeLessThan(600);
  });
});
