import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, LOCALES, pageAt, type Locale } from "./site";

// The diagram and the formulas of a page, drawn when the page was built: they are in its HTML,
// they follow the color mode, they fit a phone, and a reader who reads them aloud is told what
// they say.

const GUIDE = "/docs/writing/diagrams";
const guide = (locale: Locale) => pageAt(locale, GUIDE).path;

const figure = (page: Page, locale: Locale): Locator =>
  page.getByRole("figure", { name: COPY[locale]["diagram.name"] });

const katex = (page: Page) => page.locator(".katex");

const luminance = (color: string): number => {
  const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map(Number);
  const scale = color.startsWith("color(") ? 255 : 1;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) * scale;
};

/** The colors the diagram draws with: its boxes' fill and stroke, and the color of its words. */
const palette = (page: Page) =>
  page
    .locator("figure svg")
    .first()
    .evaluate((svg) => {
      const box = svg.querySelector("rect, ellipse, path");
      const word = svg.querySelector("text");
      if (!box || !word) throw new Error("the diagram has no box or no words");
      const painted = getComputedStyle(box);
      return {
        fill: painted.fill,
        stroke: painted.stroke,
        text: getComputedStyle(word).fill,
      };
    });

test.describe("the diagram of a page", () => {
  for (const locale of LOCALES) {
    test(`is in the HTML of the page, drawn with its nodes and lines, in ${locale}`, async ({
      request,
    }) => {
      // Before a script runs: a reader with none, or a crawler, gets the picture.
      const html = await (await request.get(guide(locale))).text();
      expect(html).toContain("<svg");
      expect(html).toContain("Nodes: Client; API; Storage.");
      for (const word of ["Client", "WebDAV", "Davloom", "API", "Storage"]) {
        expect(html).toContain(`>${word}</`);
      }
      expect(html).not.toContain(COPY[locale]["diagram.failed"]);
    });

    test(`shows its words and can be read aloud, in ${locale}`, async ({ page }) => {
      await page.goto(guide(locale));
      const diagram = figure(page, locale);
      await expect(diagram).toBeVisible();
      for (const word of ["Client", "WebDAV", "Davloom", "API", "Storage"]) {
        await expect(diagram.getByText(word, { exact: true })).toBeVisible();
      }
      // What a screen reader says: the nodes, and what is connected to what.
      const picture = diagram.getByRole("img", { name: COPY[locale]["diagram.name"] });
      await expect(picture).toBeVisible();
      await expect(picture.locator("desc")).toHaveText(
        "Nodes: Client; API; Storage. Connections: Client to API (WebDAV); API to Storage.",
      );
      await expect(page.getByText(COPY[locale]["diagram.failed"])).toHaveCount(0);
    });

    test(`stays inside the window, and can be scrolled by the keyboard when it is wider, in ${locale}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(guide(locale));
      const diagram = figure(page, locale);
      await expect(diagram).toBeVisible();
      const box = await diagram.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320 + 1);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
      // A box that scrolls takes the keyboard's focus, so that its arrow keys move it.
      await diagram.focus();
      await expect(diagram).toBeFocused();
    });
  }

  for (const scheme of ["light", "dark"] as const) {
    test(`is drawn in the colors of a ${scheme} page, and its words can be read there`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(guide("en"));
      await expect(figure(page, "en")).toBeVisible();
      const { text, fill } = await palette(page);
      // The words are the dark ones on a light page and the light ones on a dark page.
      if (scheme === "light") expect(luminance(text)).toBeLessThan(110);
      else expect(luminance(text)).toBeGreaterThan(145);
      expect(fill).not.toBe("");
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

test.describe("the formulas of a page", () => {
  for (const locale of LOCALES) {
    test(`are set by KaTeX, inline and as blocks, with no error, in ${locale}`, async ({
      page,
    }) => {
      await page.goto(guide(locale));
      await expect(katex(page)).toHaveCount(3);
      await expect(page.locator(".katex-error")).toHaveCount(0);
      await expect(katex(page).first()).toBeVisible();
      // Two are blocks, set on lines of their own; the third runs in the sentence.
      await expect(page.locator(".katex-display")).toHaveCount(2);
      const inline = katex(page).first();
      const sentence = inline.locator("xpath=ancestor::*[@role='paragraph'][1]");
      await expect(sentence).toContainText(locale === "en" ? "Euler's identity is" : "欧拉恒等式");
    });

    test(`tell a screen reader the formula as MathML and keep its TeX, in ${locale}`, async ({
      page,
    }) => {
      await page.goto(guide(locale));
      const formulas = page.locator("math");
      await expect(formulas).toHaveCount(3);
      const tex = await formulas.evaluateAll((list) =>
        list.map((math) => math.querySelector("annotation")?.textContent ?? ""),
      );
      expect(tex[0]).toBe("e^{i\\pi} + 1 = 0");
      expect(tex[1]).toContain("\\int_0^\\infty");
      expect(tex[2]).toContain("\\sum_{k=1}^{n}");
      // The picture of the formula is hidden from a screen reader, which has the MathML.
      await expect(katex(page).first().locator("[aria-hidden=true]").first()).toBeAttached();
    });
  }

  test("draw with the font of KaTeX, which the page loads for them", async ({ page }) => {
    await page.goto(guide("en"));
    await expect
      .poll(() => page.evaluate(() => document.fonts.check('1em "KaTeX_Main"')))
      .toBe(true);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            [...document.fonts].filter(
              (font) => font.family.includes("KaTeX") && font.status === "loaded",
            ).length,
        ),
      )
      .toBeGreaterThan(0);
  });

  test("have the color of the text around them, in the dark mode too", async ({ page }) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(guide("en"));
      const same = await page
        .locator(".katex")
        .first()
        .evaluate((formula) => {
          const sentence = formula.closest('[role="paragraph"]');
          return sentence === null
            ? ""
            : getComputedStyle(formula).color === getComputedStyle(sentence).color
              ? "same"
              : `${getComputedStyle(formula).color} vs ${getComputedStyle(sentence).color}`;
        });
      expect(same, scheme).toBe("same");
    }
  });

  test("do not make the page scroll sideways on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(guide("en"));
    await expect(page.locator(".katex-display").first()).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
});

test("a page without a formula does not load the fonts of KaTeX", async ({ page }) => {
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("KaTeX")) fonts.push(request.url());
  });
  await page.goto("/docs/quickstart");
  expect(fonts).toEqual([]);
});
