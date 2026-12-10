import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, pageAt, type Locale } from "./site";

// The Mermaid diagram of the writing guide. The build drew it with Mermaid in headless Chromium,
// so it is SVG in the page's HTML, which needs no script, follows the color mode, has a name and its
// text for a screen reader, and costs the page no Mermaid. When the drawings cannot be had, the
// reader's browser loads Mermaid and draws it instead.

const GUIDE = "/docs/writing/diagrams";
const guide = (locale: Locale) => pageAt(locale, GUIDE).path;

/** The diagram's `accTitle`, its name, and words on its boxes, in each language. */
const DIAGRAM = {
  en: {
    name: "How a WebDAV request is answered",
    words: ["WebDAV client", "Worker", "Key valid?", "Storage", "401 Unauthorized"],
    source: "client([WebDAV client])",
  },
  "zh-CN": {
    name: "WebDAV 请求如何得到响应",
    words: ["WebDAV 客户端", "Worker", "密钥有效？", "存储", "401 未授权"],
    source: "client([WebDAV 客户端])",
  },
} as const;

/** The guide's sequence diagram: its name and its participants, in each language. */
const SEQUENCE = {
  en: { name: "How a file is uploaded", actors: ["WebDAV client", "Worker", "Storage"] },
  "zh-CN": { name: "文件如何上传", actors: ["WebDAV 客户端", "Worker", "存储"] },
} as const;

/** Mermaid's own files, which a page whose diagrams the build drew never asks for. */
const MERMAID_FILES = /\/assets\/mermaid-\d[^/]*\//;

const figure = (page: Page, locale: Locale): Locator =>
  page.getByRole("figure", { name: DIAGRAM[locale].name });

const picture = (page: Page, locale: Locale): Locator =>
  figure(page, locale).getByRole("img", { name: DIAGRAM[locale].name });

/** Every address the page asks for, from now on. */
const requests = (page: Page): string[] => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  return asked;
};

const luminance = (color: string): number => {
  const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map(Number);
  const scale = color.startsWith("color(") ? 255 : 1;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) * scale;
};

/** The colors the diagram paints: a box's fill and outline, and its words. */
const palette = (page: Page) =>
  picture(page, "en")
    .locator("svg")
    .evaluate((svg) => {
      const box = svg.querySelector(".node rect, .node path, .node polygon");
      const word = svg.querySelector(".node text");
      if (!box || !word) throw new Error("the diagram has no box or no words");
      return {
        fill: getComputedStyle(box).fill,
        stroke: getComputedStyle(box).stroke,
        text: getComputedStyle(word).fill,
      };
    });

test.describe("a Mermaid diagram the build drew", () => {
  for (const locale of LOCALES) {
    test(`is SVG in the HTML of the page, with no script, in ${locale}`, async ({ request }) => {
      const html = await (await request.get(guide(locale))).text();
      const start = html.indexOf(`aria-label="${DIAGRAM[locale].name}"`);
      expect(start).toBeGreaterThan(-1);
      const end = html.indexOf("</figure>", start);
      const diagram = html.slice(start, end);
      expect(diagram).toContain("<svg");
      expect(diagram).toContain("light-dark(");
      expect(diagram).not.toContain("<script");
      expect(diagram).not.toContain("<foreignObject");
      expect(diagram).not.toMatch(/\son[a-z]+=/i);
      // Mermaid writes each word of a label as a <tspan> of its own, the space before it included.
      for (const label of DIAGRAM[locale].words) {
        for (const [index, word] of label.split(" ").entries()) {
          expect(diagram).toContain(`>${index === 0 ? "" : " "}${word}<`);
        }
      }
      expect(html).not.toContain(COPY[locale]["mermaid.loading"]);
    });

    test(`is a named picture with its text, and Mermaid is never loaded, in ${locale}`, async ({
      page,
    }) => {
      const asked = requests(page);
      await page.goto(guide(locale));
      const diagram = picture(page, locale);
      await expect(diagram).toBeVisible();
      for (const word of DIAGRAM[locale].words) {
        await expect(diagram.getByText(word, { exact: true })).toBeVisible();
      }
      // A screen reader is told its name, and its text as the description.
      await expect(diagram).toHaveAccessibleDescription(
        new RegExp(`accTitle: ${DIAGRAM[locale].name}`),
      );
      // A reader can open the text under it.
      const source = figure(page, locale).getByText(COPY[locale]["mermaid.source"]);
      await expect(source).toBeVisible();
      await source.click();
      await expect(figure(page, locale).locator("pre")).toContainText(DIAGRAM[locale].source);
      await expect(page.getByRole("alert")).toHaveCount(0);
      expect(asked.filter((url) => MERMAID_FILES.test(url))).toEqual([]);
    });
  }

  // Mermaid numbers the ids of a sequence diagram's parts, so the build draws each color mode in a
  // page of its own; otherwise the two drawings cannot be made one and the diagram is not drawn.
  for (const locale of LOCALES) {
    test(`includes a sequence diagram as inline SVG, in ${locale}`, async ({ request, page }) => {
      const { name, actors } = SEQUENCE[locale];
      const html = await (await request.get(guide(locale))).text();
      const start = html.indexOf(`aria-label="${name}"`);
      expect(start).toBeGreaterThan(-1);
      const diagram = html.slice(start, html.indexOf("</figure>", start));
      expect(diagram).toContain("<svg");
      expect(diagram).toContain('aria-roledescription="sequence"');
      expect(diagram).toContain("light-dark(");
      expect(diagram).not.toContain("<script");
      await page.goto(guide(locale));
      const sequence = page.getByRole("figure", { name }).getByRole("img", { name });
      await expect(sequence).toBeVisible();
      for (const actor of actors) {
        await expect(sequence.getByText(actor, { exact: true }).first()).toBeVisible();
      }
    });
  }

  test("stays inside a phone's window, and scrolls by the keyboard when it is wider", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(guide("en"));
    await expect(picture(page, "en")).toBeVisible();
    const box = await figure(page, "en").boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320 + 1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await picture(page, "en").focus();
    await expect(picture(page, "en")).toBeFocused();
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`is drawn in the colors of a ${scheme} page`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(guide("en"));
      await expect(picture(page, "en")).toBeVisible();
      const { fill, stroke, text } = await palette(page);
      if (scheme === "light") {
        expect(luminance(text)).toBeLessThan(110);
        expect(luminance(fill)).toBeGreaterThan(200);
      } else {
        expect(luminance(text)).toBeGreaterThan(145);
        expect(luminance(fill)).toBeLessThan(80);
      }
      expect(stroke).not.toBe(fill);
    });
  }

  test("takes the other colors when the reader switches the color mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(guide("en"));
    const light = await palette(page);
    await page.getByRole("button", { name: COPY.en["theme.toggle"] }).click();
    await expect.poll(async () => (await palette(page)).text).not.toBe(light.text);
  });
});

test.describe("a Mermaid diagram without a script", () => {
  test.use({ javaScriptEnabled: false, expected: { ignore: [/^requestfailed: .* csp$/] } });

  for (const scheme of ["light", "dark"] as const) {
    test(`is shown with its words and its text, on a ${scheme} page`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(guide("en"), { waitUntil: "load" });
      await expect(picture(page, "en")).toBeVisible();
      await expect(picture(page, "en").getByText("Worker", { exact: true })).toBeVisible();
      const { text } = await palette(page);
      if (scheme === "light") expect(luminance(text)).toBeLessThan(110);
      else expect(luminance(text)).toBeGreaterThan(145);
      await figure(page, "en").getByText(COPY.en["mermaid.source"]).click();
      await expect(figure(page, "en").locator("pre")).toContainText(DIAGRAM.en.source);
    });
  }
});

test.describe("a Mermaid diagram the drawings of the build do not reach", () => {
  // The drawings are refused, so the page draws the diagram itself.
  test.use({
    expected: {
      ignore: [/mermaid-diagrams-/, /^console\.error: Failed to load resource: net::ERR_FAILED/],
    },
  });

  for (const locale of LOCALES) {
    test(`is drawn by Mermaid in the reader's browser, in ${locale}`, async ({ page }) => {
      await page.route(/\/assets\/mermaid-diagrams-[^/]*\.js$/, (route) => route.abort("failed"));
      const asked = requests(page);
      // A page without a diagram, then the guide, opened in the browser as a reader follows a link.
      await page.goto(pageAt(locale, "/docs/quickstart").path);
      expect(asked.filter((url) => MERMAID_FILES.test(url))).toEqual([]);
      const link = page.locator(`a[href="${guide(locale)}"]`).first();
      await link.evaluate((anchor: HTMLAnchorElement) => anchor.click());
      await expect(page).toHaveURL(new RegExp(`${guide(locale)}$`));
      const diagram = picture(page, locale);
      await expect(diagram).toBeVisible({ timeout: 30_000 });
      for (const word of DIAGRAM[locale].words) {
        await expect(diagram.getByText(word, { exact: true })).toBeVisible();
      }
      expect(await diagram.locator("svg").innerHTML()).toContain("light-dark(");
      await expect(page.getByRole("alert")).toHaveCount(0);
      expect(asked.some((url) => MERMAID_FILES.test(url))).toBe(true);
    });
  }
});
