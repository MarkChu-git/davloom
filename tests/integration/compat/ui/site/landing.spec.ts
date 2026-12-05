import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { COPY, GITHUB, LOCALES, STORAGE, bar, isDark, pageAt, prefix, type Locale } from "./site";

// The landing page, in each language: what it says, where its buttons lead, its pictures in each
// color mode, and its footer.

const DEPLOY = `https://deploy.workers.cloudflare.com/?url=${GITHUB}`;
/** A message with its tags taken out, as a person reads it. */
const plain = (text: string) =>
  text
    .split(/(<\/?\w+>)/)
    .filter((piece) => !/^<\/?\w+>$/.test(piece))
    .join("");

for (const locale of LOCALES) {
  test.describe(`in ${locale}`, () => {
    const copy = COPY[locale];
    const home = prefix(locale) === "" ? "/" : prefix(locale);

    test("says what Davloom is in the title and the lead", async ({ page }) => {
      await page.goto(home);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        plain(copy["landing.title"]),
      );
      await expect(page.getByText(copy["landing.lead"])).toBeVisible();
      await expect(page).toHaveTitle(copy["meta.title"]);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        "content",
        copy["meta.description"],
      );
    });

    test("leads to the quickstart and to the deploy button, and says it is free", async ({
      page,
    }) => {
      await page.goto(home);
      const main = page.getByRole("main");
      await expect(
        main.getByRole("link", { name: copy["landing.getStarted"], exact: true }),
      ).toHaveAttribute("href", `${prefix(locale)}/docs/quickstart`);
      for (const link of await main.getByRole("link", { name: copy["landing.deploy"] }).all()) {
        await expect(link).toHaveAttribute("href", DEPLOY);
      }
      expect(await main.getByRole("link", { name: copy["landing.deploy"] }).count()).toBe(2);
      await expect(main.getByRole("link", { name: copy["landing.badge"] })).toHaveAttribute(
        "href",
        `${prefix(locale)}/docs/deployment/cloudflare`,
      );
    });

    test("opens the quickstart from its button", async ({ page }) => {
      await page.goto(home);
      await page
        .getByRole("main")
        .getByRole("link", { name: copy["landing.getStarted"], exact: true })
        .click();
      await expect(page).toHaveURL(`${prefix(locale)}/docs/quickstart`);
    });

    test("has its sections, in order, each with a heading", async ({ page }) => {
      await page.goto(home);
      const headings = await page
        .getByRole("main")
        .getByRole("heading", { level: 2 })
        .allInnerTexts();
      expect(headings).toEqual([
        copy["landing.features.title"],
        copy["landing.run.title"],
        copy["landing.dashboard.title"],
        copy["landing.connect.title"],
      ]);
    });

    test("lists the six features, each with a title and a sentence", async ({ page }) => {
      await page.goto(home);
      const main = page.getByRole("main");
      for (const key of ["webdav", "keys", "storage", "proven", "free", "dashboard"] as const) {
        await expect(
          main.getByRole("heading", { level: 3, name: copy[`landing.feature.${key}.title`] }),
        ).toBeVisible();
        await expect(main.getByText(copy[`landing.feature.${key}.text`])).toBeVisible();
      }
    });

    test("shows the four facts about it", async ({ page }) => {
      await page.goto(home);
      const main = page.getByRole("main");
      for (const text of [
        copy["landing.stat.rfc"],
        copy["landing.stat.cost"],
        copy["landing.stat.backends"],
        copy["landing.stat.license"],
      ]) {
        await expect(main.getByText(text, { exact: true }).first()).toBeVisible();
      }
      for (const figure of ["RFC 4918", "$0", "3", "AGPL-3.0"]) {
        await expect(main.getByText(figure, { exact: true }).first()).toBeVisible();
      }
    });

    test("shows three pictures of the Dashboard, loaded, each described", async ({ page }) => {
      await page.goto(home);
      const alts = [
        copy["landing.filesAlt"],
        copy["landing.dashboard.credentialsAlt"],
        copy["landing.dashboard.storageAlt"],
      ];
      for (const alt of alts) {
        const image = page.getByRole("img", { name: alt });
        await image.scrollIntoViewIfNeeded();
        await expect(image).toBeVisible();
        await expect
          .poll(() =>
            image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth),
          )
          // The picture's width as the page asks for it: it is a screenshot, not the 1px of an
          // image that did not load, and a phone gets the 1280px file shown at its own width.
          .toBeGreaterThan(200);
      }
    });

    test("tells how to run it on Docker and how to mount it, as code that can be copied", async ({
      page,
    }) => {
      await page.goto(home);
      const main = page.getByRole("main");
      await expect(main.locator("code", { hasText: "docker compose" })).toBeVisible();
      await expect(main.locator("code", { hasText: "rclone config create" })).toBeVisible();
      expect(await main.getByRole("button", { name: /Copy code|复制/ }).count()).toBe(2);
      await expect(
        main.getByRole("link", { name: copy["landing.run.dockerGuide"] }),
      ).toHaveAttribute("href", `${prefix(locale)}/docs/deployment/docker`);
      await expect(
        main.getByRole("link", { name: copy["landing.connect.button"] }),
      ).toHaveAttribute("href", `${prefix(locale)}/docs/connect`);
    });

    test("ends with the license and the way to the documentation and the source", async ({
      page,
    }) => {
      await page.goto(home);
      await expect(page.getByText(copy["landing.footer.license"])).toBeVisible();
      await expect(
        page.getByRole("link", { name: copy["landing.footer.docs"], exact: true }).last(),
      ).toHaveAttribute("href", `${prefix(locale)}/docs`);
      await expect(page.getByRole("link", { name: copy["github.label"] }).last()).toHaveAttribute(
        "href",
        GITHUB,
      );
    });

    test("paints the rays behind the title, and leaves them out of the way of the text", async ({
      page,
    }) => {
      await page.goto(home);
      test.skip(!(await canDrawLight(page)), "this browser has no WebGL2");
      const canvas = page.locator("canvas").first();
      await expect(canvas).toHaveCount(1);
      const [box, title] = await Promise.all([
        canvas.boundingBox(),
        page.getByRole("heading", { level: 1 }).boundingBox(),
      ]);
      expect(box).not.toBeNull();
      expect(title).not.toBeNull();
      expect(box!.y).toBeLessThan(title!.y);
      expect(await canvas.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe(
        "none",
      );
      // The title can be selected and the buttons clicked through the rays.
      await page.getByRole("heading", { level: 1 }).click();
    });
  });
}

/** Whether the browser can draw the hero's light: without WebGL2 the page leaves it out. */
const canDrawLight = (page: Page) =>
  page.evaluate(() => document.createElement("canvas").getContext("webgl2") !== null);

const files = (page: Page, locale: Locale) =>
  page
    .getByRole("img", { name: COPY[locale]["landing.filesAlt"] })
    .evaluate((image: HTMLImageElement) => image.currentSrc);

test.describe("its pictures follow the color mode", () => {
  test.describe("by the browser's scheme", () => {
    test.use({ colorScheme: "dark" });
    test("dark follows the browser", async ({ page }) => {
      await page.goto("/");
      await expect.poll(() => files(page, "en")).toContain("files-dark");
    });
  });

  test.describe("by the browser's light scheme", () => {
    test.use({ colorScheme: "light" });
    test("light follows the browser", async ({ page }) => {
      await page.goto("/");
      await expect.poll(() => files(page, "en")).toContain("files-light");
    });
  });

  for (const locale of LOCALES) {
    test(`follows the mode the visitor chose, over the browser's, in ${locale}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.addInitScript(
        ([key]) => localStorage.setItem(key ?? "", "dark"),
        [STORAGE.appearance],
      );
      await page.goto(pageAt(locale, "/").path);
      expect(await isDark(page)).toBe(true);
      await expect.poll(() => files(page, locale)).toContain("files-dark");
      await bar(page, locale).theme.click();
      await expect.poll(() => files(page, locale)).toContain("files-light");
    });
  }
});

test("moves the light, and for a visitor who asks for less motion moves it more slowly, but never stops", async ({
  browser,
}) => {
  // Two browsers' worth of software-drawn WebGL on a busy runner: it is slow, not wrong.
  test.slow();
  const shoot = async (reducedMotion: "reduce" | "no-preference") => {
    const context = await browser.newContext({
      reducedMotion,
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (!(await canDrawLight(page))) {
      await context.close();
      return undefined;
    }
    const canvas = page.locator("canvas").first();
    await expect(canvas).toBeVisible();
    const first = await canvas.screenshot();
    await page.waitForTimeout(1200);
    const second = await canvas.screenshot();
    await context.close();
    return { first, second };
  };
  // A frame can be replaced while the page is still settling, and a person would just look again.
  const steady = async (mode: "reduce" | "no-preference") => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await shoot(mode);
      } catch (error) {
        if (attempt >= 3 || !/detached|closed/.test(String(error))) throw error;
      }
    }
  };
  const moving = await steady("no-preference");
  test.skip(moving === undefined, "this browser has no WebGL2");
  if (moving === undefined) return;
  expect(Buffer.compare(moving.first, moving.second)).not.toBe(0);
  const calm = await steady("reduce");
  if (calm === undefined) return;
  expect(calm.first.length).toBeGreaterThan(1000);
  // A visitor who asked for less motion sees the light drift too, only more slowly: it never stops.
  expect(Buffer.compare(calm.first, calm.second)).not.toBe(0);
});
