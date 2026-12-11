import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { bar, DIST, openSidebar, prefix, type Locale } from "./site";

// A page loads only the Markdown it shows: every page knows the titles, anchors and links of the
// documentation, and the text of a page is a script of its own, which only that page loads.

/** The scripts that hold the text of one page, by their address, with the page's title. */
const CONTENT_CHUNKS: ReadonlyMap<string, string> = new Map(
  readdirSync(resolve(DIST, "assets")).flatMap((name) => {
    if (!name.endsWith(".js")) return [];
    const code = readFileSync(resolve(DIST, "assets", name), "utf8");
    const title = /^(?:var|const|let) \w+=(["'`])# ([^\n]*?)(?:\\n|\n)/.exec(code)?.[2];
    return title === undefined ? [] : [[`/assets/${name}`, title] as const];
  }),
);

/** The title of a page, from the Markdown file the build wrote for it. */
const titleOf = (path: string): string => {
  const markdown = readFileSync(resolve(DIST, `.${path}.md`), "utf8");
  return /^# (.*)$/m.exec(markdown)?.[1] ?? "";
};

/** Whether an id is a heading's anchor, not one React made for a part of the page's frame. */
const isAnchor = (id: string): boolean => id !== "" && !id.startsWith("_R_");

/** The anchors of the headings of a page as the server wrote them. */
const anchorsOf = (path: string): string[] =>
  [...readFileSync(resolve(DIST, `.${path}.html`), "utf8").matchAll(/<h[1-6][^>]* id="([^"]+)"/g)]
    .map((match) => match[1] ?? "")
    .filter(isAnchor);

/** The titles of the pages whose text the page asked for, from the moment this is called. */
const contentRequests = (page: Page): string[] => {
  const asked: string[] = [];
  page.on("request", (request) => {
    const title = CONTENT_CHUNKS.get(new URL(request.url()).pathname);
    if (title !== undefined) asked.push(title);
  });
  return asked;
};

/** The chunk that holds a page's text. */
const chunkOf = (path: string): string => {
  const title = titleOf(path);
  const found = [...CONTENT_CHUNKS].find(([, chunkTitle]) => chunkTitle === title)?.[0];
  if (found === undefined) throw new Error(`No script holds the text of ${path}`);
  return found;
};

/** Follows the sidebar's link to a page, as a reader does, without loading another document. */
const follow = async (page: Page, locale: Locale, path: string) => {
  const sidebar = await openSidebar(page, locale);
  await sidebar.locator(`a[href="${path}"]`).first().click();
  await expect(page).toHaveURL(path);
};

test("the page lists a script for the text of every page of the documentation, once each", () => {
  // Every page in both languages has a title, and no two scripts hold the same page.
  expect(CONTENT_CHUNKS.size).toBeGreaterThan(20);
  expect(new Set(CONTENT_CHUNKS.values()).size).toBe(CONTENT_CHUNKS.size);
});

test.describe("a page that shows no documentation", () => {
  for (const path of ["/", "/zh", "/reference", "/zh/reference", "/reference/post-keys"]) {
    test(`loads the text of no page of the documentation: ${path}`, async ({ page }) => {
      const asked = contentRequests(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(asked).toEqual([]);
    });
  }
});

test.describe("a page of the documentation", () => {
  for (const path of ["/docs/quickstart", "/zh/docs/security"]) {
    test(`loads its own text and no other page's: ${path}`, async ({ page }) => {
      const asked = contentRequests(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(asked).toEqual([titleOf(path)]);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(titleOf(path));
    });
  }
});

test.describe("moving between pages of the documentation in the page", () => {
  for (const locale of ["en", "zh-CN"] as const) {
    const at = (base: string) => `${prefix(locale)}${base}`;
    test(`loads each page's text and shows it whole, with its anchors, in ${locale}`, async ({
      page,
    }) => {
      const asked = contentRequests(page);
      await page.goto(at("/docs/quickstart"));
      // A marker that a document the browser loads again would not have.
      await page.evaluate(() => Object.assign(window, { stayed: true }));
      for (const base of ["/docs/deployment/docker", "/docs/security", "/docs/connect"]) {
        await follow(page, locale, at(base));
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(titleOf(at(base)));
        await expect
          .poll(async () =>
            (
              await page
                .locator("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]")
                .evaluateAll((headings) => headings.map((heading) => heading.id))
            ).filter(isAnchor),
          )
          .toEqual(anchorsOf(at(base)));
      }
      expect(await page.evaluate(() => "stayed" in window)).toBe(true);
      // Each page's text once, in the order the reader went, and nothing else.
      expect(asked).toEqual(
        ["/docs/quickstart", "/docs/deployment/docker", "/docs/security", "/docs/connect"].map(
          (base) => titleOf(at(base)),
        ),
      );
    });
  }

  test("moves to a heading of the page in the other language, and shows it", async ({ page }) => {
    const anchors = anchorsOf("/docs/deployment/docker");
    const zhAnchors = anchorsOf("/zh/docs/deployment/docker");
    const index = Math.min(4, anchors.length - 1);
    await page.goto(`/docs/deployment/docker#${anchors[index]}`);
    await bar(page, "en").language.click();
    await page.getByRole("menuitem", { name: "简体中文" }).click();
    await expect(page).toHaveURL(`/zh/docs/deployment/docker#${zhAnchors[index]}`);
    await expect(page.locator(`[id="${zhAnchors[index]}"]`)).toBeInViewport();
  });

  test("starts loading a page's text when a reader points at a link to it", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a finger does not point before it presses");
    const asked = contentRequests(page);
    await page.goto("/docs/quickstart");
    await page.waitForLoadState("networkidle");
    const sidebar = await openSidebar(page, "en");
    await sidebar.locator('a[href="/docs/deployment/release"]').first().hover();
    await expect.poll(() => asked).toContain(titleOf("/docs/deployment/release"));
  });
});

test.describe("a page whose text does not load on a move", () => {
  // The aborted script fails its request, as each browser words it.
  test.use({
    expected: {
      ignore: [
        /net::ERR_FAILED|NS_ERROR_FAILURE|Blocked by Web Inspector|Load failed|aborted/i,
        /Failed to fetch|error loading dynamically imported module|Importing a module script failed/i,
      ],
    },
  });

  for (const locale of ["en", "zh-CN"] as const) {
    test(`is loaded whole from the server instead, in ${locale}`, async ({ page }) => {
      const target = `${prefix(locale)}/docs/deployment/migration`;
      const chunk = chunkOf(target);
      // The script fails for as long as the reader stays in the document they started in: a
      // pointer's preload and the move's own load both fail (a browser that caches a failed
      // import fails the second without asking), and the page the server sends loads it.
      // Its `.md` copy, the way back for a script that does not come, fails as well.
      let left = false;
      let aborted = 0;
      await page.route(
        (url) => url.pathname === chunk || url.pathname === `${target}.md`,
        (route) => {
          if (left) return route.continue();
          aborted += 1;
          return route.abort();
        },
      );
      await page.goto(`${prefix(locale)}/docs/quickstart`);
      // A move inside the page changes the address too; only a new document fires this.
      page.on("domcontentloaded", () => {
        left = true;
      });
      await page.evaluate(() => Object.assign(window, { stayed: true }));
      await follow(page, locale, target);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(titleOf(target));
      expect(aborted).toBeGreaterThan(0);
      // The browser loaded the page as a document: the one before it is gone.
      await expect.poll(() => page.evaluate(() => "stayed" in window)).toBe(false);
      await page.waitForSelector("html[data-hydrated]", { state: "attached" });
      // The page works: a move from it loads the next page in the page.
      await page.evaluate(() => Object.assign(window, { stayed: true }));
      await follow(page, locale, `${prefix(locale)}/docs/connect`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        titleOf(`${prefix(locale)}/docs/connect`),
      );
      expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    });

    test(`comes from the page's .md file when only its script fails, in ${locale}`, async ({
      page,
    }) => {
      const target = `${prefix(locale)}/docs/deployment/migration`;
      const chunk = chunkOf(target);
      await page.route(
        (url) => url.pathname === chunk,
        (route) => route.abort(),
      );
      await page.goto(`${prefix(locale)}/docs/quickstart`);
      await page.evaluate(() => Object.assign(window, { stayed: true }));
      await follow(page, locale, target);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(titleOf(target));
      expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    });
  }
});

/** The scripts of the MDX page's body, which hold its components: not its text. */
const MDX_SCRIPTS: readonly string[] = readdirSync(resolve(DIST, "assets"))
  .filter((name) => name.startsWith("writing-mdx-") && name.endsWith(".js"))
  .map((name) => `/assets/${name}`)
  .filter((path) => !CONTENT_CHUNKS.has(path));

test.describe("a prerendered page whose own scripts do not load at all", () => {
  // What the page may report here, and nothing else: the requests this test makes fail, worded
  // as each browser words a failed request or a script that did not import.
  test.use({
    expected: {
      ignore: [
        /requestfailed: \S+(?:\/assets\/\S+\.js|\.md)\b/,
        /net::ERR_FAILED|NS_ERROR_FAILURE|Blocked by Web Inspector|Load failed/i,
        /Failed to fetch|error loading dynamically imported module|Importing a module script failed/i,
      ],
    },
  });
  test.skip(
    ({ isMobile }) => isMobile,
    "a phone's sidebar is in a menu that needs the page's code",
  );

  /** What a case keeps from the page: its text's script, its .md file, the scripts of an MDX body. */
  type Blocked = "chunk" | "md" | "mdx";
  const cases: readonly (readonly [string, string, readonly Blocked[], boolean])[] = [
    ["a Markdown page whose text comes from its .md file", "/docs/quickstart", ["chunk"], true],
    [
      "a Markdown page with neither its script nor its .md file",
      "/docs/quickstart",
      ["chunk", "md"],
      false,
    ],
    [
      "the MDX page with neither its script nor its .md file",
      "/docs/writing/mdx",
      ["chunk", "md"],
      false,
    ],
    ["the MDX page without the script of its body", "/docs/writing/mdx", ["mdx"], false],
  ];

  for (const locale of ["en", "zh-CN"] as const) {
    for (const [name, base, blocked, hydrates] of cases) {
      const path = `${prefix(locale)}${base}`;
      test(`keeps ${name} readable, in ${locale}`, async ({ page }) => {
        const chunk = chunkOf(path);
        expect(MDX_SCRIPTS, "the scripts of the MDX page's body").toHaveLength(2);
        await page.route(
          (url) =>
            (blocked.includes("chunk") && url.pathname === chunk) ||
            (blocked.includes("md") && url.pathname === `${path}.md`) ||
            (blocked.includes("mdx") && MDX_SCRIPTS.includes(url.pathname)),
          (route) => route.abort(),
        );
        await page.goto(path, { waitUntil: "load" });
        // The page's text is on the screen, whole: nothing took it away.
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(titleOf(path));
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(
          await page.evaluate(
            () => document.querySelector("[role=main]")?.textContent?.length ?? 0,
          ),
        ).toBeGreaterThan(500);
        // With its text from the .md file the page hydrates and works; without it, the page
        // stays as the server wrote it.
        if (hydrates) {
          await expect(page.locator("html[data-hydrated]")).toHaveCount(1);
        } else {
          // Time for every script that did come to have run: the page is still not hydrated.
          await page.waitForTimeout(1500);
          await expect(page.locator("html[data-hydrated]")).toHaveCount(0);
        }
        // A link still goes to its page: in the page once it works, from the server otherwise.
        const next = `${prefix(locale)}/docs/connect`;
        await page.locator(`nav a[href="${next}"]:visible`).first().click();
        await expect(page).toHaveURL(next);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(titleOf(next));
      });
    }
  }
});

// The browser cancels what a page still loads when it leaves the page. A page's text it was
// loading then fails because the page is going away: nothing may come of it, neither an error,
// nor the page's .md file asked for instead, nor a move back to the page the reader left.
test.describe("a page the reader leaves while it loads another page's text", () => {
  const target = "/docs/connect";
  const away = "/zh/reference/get-keys";

  /** Holds the text of the page the link goes to, so the page is still loading it when it leaves. */
  const holdText = async (page: Page, asked: string[]) => {
    const chunk = chunkOf(target);
    await page.route(
      (url) => url.pathname === chunk || url.pathname === `${target}.md`,
      async (route) => {
        asked.push(new URL(route.request().url()).pathname);
        await new Promise((done) => setTimeout(done, 400));
        await route.continue().catch(() => undefined);
      },
    );
  };

  for (const [name, start] of [
    ["a move to it", (link: Locator) => link.dispatchEvent("click")],
    ["pointing at a link to it", (link: Locator) => link.dispatchEvent("pointerover")],
  ] as const) {
    test(`ends in silence when the reader leaves during ${name}`, async ({ page }) => {
      const asked: string[] = [];
      await holdText(page, asked);
      for (let round = 0; round < 4; round += 1) {
        await page.goto("/docs/quickstart");
        const before = asked.length;
        await start(page.locator(`a[href="${target}"]:visible`).first());
        await expect.poll(() => asked.slice(before)).toContain(chunkOf(target));
        await page.goto(away);
        // The page the reader went to stays: nothing sends them back.
        await page.waitForTimeout(300);
        await expect(page).toHaveURL(away);
      }
      // The .md file is the way back for a script the network lost, not for a page that left.
      expect(asked.filter((path) => path.endsWith(".md"))).toEqual([]);
    });
  }
});

// A `beforeunload` that leads nowhere (a link that downloads a file, a leave another handler
// cancelled) looks like a leave until the browser stays. A page's text that fails meanwhile must
// still come, from its .md file, once the page is plainly still here: a move never hangs on it.
test.describe("a page the browser started to leave but kept", () => {
  test.use({
    expected: {
      ignore: [
        /net::ERR_FAILED|NS_ERROR_FAILURE|Blocked by Web Inspector|Load failed|aborted/i,
        /Failed to fetch|error loading dynamically imported module|Importing a module script failed/i,
        // The file the download link gives is not a page: the browser saves it.
        /zz-download/,
      ],
    },
  });
  const target = "/docs/connect";

  /** Fails the text of the page the link goes to, a while after the move asked for it. */
  const failText = async (page: Page) => {
    const chunk = chunkOf(target);
    await page.route(
      (url) => url.pathname === chunk,
      async (route) => {
        await new Promise((done) => setTimeout(done, 600));
        await route.abort().catch(() => undefined);
      },
    );
  };

  const movesThere = async (page: Page) => {
    await expect(page).toHaveURL(target, { timeout: 10_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(titleOf(target), {
      timeout: 10_000,
    });
    // In this page, not by loading the page from the server.
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
  };

  test("finishes a move after a link that downloads a file", async ({ page }) => {
    await page.route("**/zz-download", (route) =>
      route.fulfill({
        body: "a file",
        headers: {
          "content-type": "application/octet-stream",
          "content-disposition": "attachment; filename=a.bin",
        },
      }),
    );
    await failText(page);
    await page.goto("/docs/quickstart");
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await page.locator(`a[href="${target}"]:visible`).first().dispatchEvent("click");
    const fulfilled = page.waitForResponse("**/zz-download");
    await page.evaluate(() => {
      window.location.href = "/zz-download";
    });
    await fulfilled;
    await movesThere(page);
  });

  test("finishes a move after a leave another handler cancelled", async ({ page }) => {
    await failText(page);
    await page.goto("/docs/quickstart");
    await page.evaluate(() => {
      Object.assign(window, { stayed: true });
      window.addEventListener("beforeunload", (event) => event.preventDefault());
    });
    let asked = false;
    page.on("dialog", async (dialog) => {
      asked = dialog.type() === "beforeunload";
      await dialog.dismiss();
    });
    // A click the reader made, which lets the page ask before it is left.
    await page.locator(`a[href="${target}"]:visible`).first().click();
    await page.evaluate(() => {
      window.location.href = "/docs/security";
    });
    await expect.poll(() => asked).toBe(true);
    await movesThere(page);
  });
});

// WebKit cancels a page's loads as soon as the browser starts to leave it, but hides the page only
// once the next one answers. A slow site must not see its page replaced by the one the move in this
// page was loading, even when that move fails for good and would load the page whole.
test.describe("a page the reader leaves for a site that answers slowly", () => {
  test.use({
    expected: {
      ignore: [
        /net::ERR_FAILED|NS_ERROR_FAILURE|Blocked by Web Inspector|Load failed|aborted/i,
        /Failed to fetch|error loading dynamically imported module|Importing a module script failed/i,
      ],
    },
  });

  test("goes to that site, not to the page the move was loading", async ({ page }) => {
    const target = "/docs/connect";
    const chunk = chunkOf(target);
    const away = "https://slow-site.test/";
    // The move's text and its `.md` copy both fail, a while after they are asked for.
    await page.route(
      (url) => url.pathname === chunk || url.pathname === `${target}.md`,
      async (route) => {
        await new Promise((done) => setTimeout(done, 600));
        await route.abort().catch(() => undefined);
      },
    );
    // The other site answers after much longer than the page waits after a leave starts.
    await page.route(
      (url) => url.hostname === "slow-site.test",
      async (route) => {
        await new Promise((done) => setTimeout(done, 6_000));
        await route
          .fulfill({
            contentType: "text/html",
            body: "<!DOCTYPE html><title>Slow site</title><h1>Slow site</h1>",
          })
          .catch(() => undefined);
      },
    );
    const documents: string[] = [];
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
        documents.push(request.url());
      }
    });
    await page.goto("/docs/quickstart");
    await page.locator(`a[href="${target}"]:visible`).first().dispatchEvent("click");
    await page.evaluate((url) => {
      window.location.href = url;
    }, away);
    await page.waitForURL(away, { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Slow site");
    expect(documents.map((url) => new URL(url).pathname)).not.toContain(target);
  });
});

// The router reloads the page once when a route's script fails to import, which after a deploy
// brings the new scripts. WebKit fails a page's imports as soon as the browser starts to leave
// it, so that reload would pull the reader back to the page they are leaving.
test.describe("a move whose route's script fails as the reader leaves the page", () => {
  test.use({
    expected: {
      ignore: [
        /net::ERR_FAILED|NS_ERROR_FAILURE|Blocked by Web Inspector|Load failed|aborted/i,
        /Failed to fetch|error loading dynamically imported module|Importing a module script failed/i,
      ],
    },
  });

  test("leaves the reader on the page they went to", async ({ page, browserName }) => {
    // Only WebKit fails a page's imports before the next page is in; the others keep them.
    test.skip(browserName !== "webkit", "WebKit alone cancels a page's imports as it leaves");
    const away = "/zh/reference/get-keys";
    const documents: string[] = [];
    page.on("request", (request) => {
      if (request.isNavigationRequest()) documents.push(new URL(request.url()).pathname);
    });
    await page.goto("/");
    // The page already has the text of the page the link goes to (the reader pointed at it), so
    // nothing holds the move but the route's own scripts, which are still on their way.
    const text = page.waitForResponse((response) => response.url().endsWith(chunkOf("/docs")));
    await page.locator('a[href="/docs"]:visible').first().dispatchEvent("pointerover");
    await text;
    let left = false;
    await page.route(
      (url) => url.pathname.startsWith("/assets/") && !CONTENT_CHUNKS.has(url.pathname),
      async (route) => {
        if (!left) await new Promise((done) => setTimeout(done, 300));
        await route.continue().catch(() => undefined);
      },
    );
    // The next page is slow to come, so the page the reader leaves still runs meanwhile.
    await page.route(
      (url) => url.pathname === away,
      async (route) => {
        const response = await route.fetch();
        await new Promise((done) => setTimeout(done, 1500));
        await route.fulfill({ response }).catch(() => undefined);
      },
    );
    await page.locator('a[href="/docs"]:visible').first().dispatchEvent("click");
    await page.evaluate((path) => {
      window.location.href = path;
    }, away);
    left = true;
    await expect(page).toHaveURL(away, { timeout: 10_000 });
    await page.waitForTimeout(500);
    expect(documents).toEqual(["/", away]);
  });
});
