import { expect, test } from "./fixtures";
import { COPY, LOCALES, PAGES, follow, prefix } from "./site";
import { OPERATIONS, referencePath } from "../../../../../apps/site/src/api/spec";

// The API reference: the index of the operations and one page for each.

const ENDPOINTS = PAGES.filter((page) => page.kind === "endpoint");

test("has one page for each operation of the API, in each language", () => {
  for (const locale of LOCALES) {
    const wanted = OPERATIONS.map((operation) => referencePath(operation, locale)).toSorted();
    const built = ENDPOINTS.filter((page) => page.locale === locale)
      .map((page) => page.path)
      .toSorted();
    expect(built).toEqual(wanted);
  }
});

for (const locale of LOCALES) {
  test.describe(`the index in ${locale}`, () => {
    test("lists every operation once, with its method and path, and goes to its page", async ({
      page,
    }) => {
      await page.goto(`${prefix(locale)}/reference`);
      const links = page.getByRole("main").getByRole("link");
      for (const operation of OPERATIONS) {
        const target = referencePath(operation, locale);
        const link = page.getByRole("main").locator(`a[href="${target}"]`);
        await expect(link, operation.id).toHaveCount(1);
        const item = page
          .getByRole("listitem")
          .filter({ has: page.locator(`a[href="${target}"]`) });
        await expect(item).toContainText(operation.method);
        await expect(item.locator("code")).toHaveText(operation.path);
      }
      expect(await links.count()).toBeGreaterThanOrEqual(OPERATIONS.length);
    });

    test("opens an operation by a click", async ({ page }) => {
      await page.goto(`${prefix(locale)}/reference`);
      const operation = OPERATIONS.find((candidate) => candidate.slug === "post-keys");
      expect(operation).toBeDefined();
      await page
        .getByRole("main")
        .locator(`a[href="${referencePath(operation!, locale)}"]`)
        .click();
      await expect(page).toHaveURL(`${prefix(locale)}/reference/post-keys`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    test("explains the authentication, with its anchor", async ({ page }) => {
      await page.goto(`${prefix(locale)}/reference#authentication`);
      await expect(page.locator("#authentication")).toBeInViewport();
      await expect(page.locator("#authentication")).toHaveText(COPY[locale]["ref.authTitle"]);
    });

    test("groups the operations under headings that are all used", async ({ page }) => {
      await page.goto(`${prefix(locale)}/reference`);
      const groups = await page
        .getByRole("main")
        .getByRole("heading", { level: 2 })
        .evaluateAll((headings) => headings.map((heading) => heading.textContent ?? ""));
      expect(groups.length).toBeGreaterThanOrEqual(5);
      expect(new Set(groups).size).toBe(groups.length);
    });
  });
}

test.describe("an operation", () => {
  for (const endpoint of ENDPOINTS) {
    const operation = OPERATIONS.find(
      (candidate) => referencePath(candidate, endpoint.locale) === endpoint.path,
    );
    test(`${endpoint.path} shows what it is, how to call it and what it answers`, async ({
      page,
    }) => {
      expect(operation, endpoint.path).toBeDefined();
      if (operation === undefined) return;
      const copy = COPY[endpoint.locale];
      await page.goto(endpoint.path);
      const main = page.getByRole("main");
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(main).toContainText(operation.method);
      await expect(main.locator("code", { hasText: operation.path }).first()).toBeVisible();
      await expect(
        main.getByRole("heading", { level: 2, name: copy["ref.responses"] }),
      ).toBeVisible();
      // The example request, and one example of an answer, as code that can be copied.
      // They sit beside the page, not in its column.
      await expect(page.getByText(copy["ref.request"]).first()).toBeVisible();
      expect(
        await page.getByRole("button", { name: /Copy code|复制/ }).count(),
      ).toBeGreaterThanOrEqual(2);
      // It says whether it needs a session, in the language of the page.
      await expect(main).toContainText(
        operation.isPublic ? copy["ref.public"] : (copy["ref.session"].split(/[:：]/)[0] ?? ""),
      );
    });
  }

  test("links the refusal of every answer to the error codes", async ({ page }) => {
    await page.goto("/reference/post-keys");
    await expect(
      page.getByRole("main").getByRole("link", { name: "Management API" }),
    ).toHaveAttribute("href", /^\/docs\/api#/);
    await page.goto("/zh/reference/post-keys");
    await expect(page.getByRole("main").getByRole("link", { name: "管理 API" })).toHaveAttribute(
      "href",
      /^\/zh\/docs\/api#/,
    );
  });

  for (const locale of LOCALES) {
    test(`links to each of its fields, and marks the one a link goes to, in ${locale}`, async ({
      page,
    }) => {
      const operation = OPERATIONS.find((candidate) => candidate.slug === "post-keys");
      expect(operation).toBeDefined();
      await page.goto(referencePath(operation!, locale));
      const [before] = COPY[locale]["ref.fieldLink"].split("{name}");
      const links = page.getByRole("main").getByRole("link", { name: new RegExp(`^${before}`) });
      expect(await links.count()).toBeGreaterThan(0);
      const link = links.last();
      const href = (await link.getAttribute("href")) ?? "";
      expect(href).toMatch(/^#[A-Za-z0-9_.-]+$/);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`${href}$`));
      // The row the address names is the one the page marks, and it sits inside the window.
      await expect(page.locator(":target")).toHaveAttribute("id", href.slice(1));
      await expect(page.locator(":target")).toBeInViewport();
    });
  }

  test("walks through every operation by the pager, in the order of the index, and back", async ({
    page,
  }) => {
    await page.goto("/reference");
    const hrefs = await page
      .getByRole("main")
      .locator("a[href^='/reference/']")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    expect(hrefs).toHaveLength(OPERATIONS.length);
    const previous = page.getByRole("link", { name: /^Previous/ });
    const next = page.getByRole("link", { name: /^Next/ });
    await page.goto(hrefs[0] ?? "/");
    await expect(previous).toHaveCount(0);
    for (const href of hrefs.slice(1)) {
      await expect(async () => {
        await follow(next);
        await expect(page).toHaveURL(href, { timeout: 1500 });
      }).toPass();
    }
    await expect(next).toHaveCount(0);
    for (const href of hrefs.toReversed().slice(1)) {
      await expect(async () => {
        await follow(previous);
        await expect(page).toHaveURL(href, { timeout: 1500 });
      }).toPass();
    }
    await expect(previous).toHaveCount(0);
  });
});
