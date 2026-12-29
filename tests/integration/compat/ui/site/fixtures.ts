import { expect, test as base, type Page } from "@playwright/test";

/**
 * Playwright's test, with one check added to every test: the page logged no error or warning,
 * threw nothing, failed no request and got no answer of 400 or more. A test that expects one of
 * them says which with `test.use({ expected: { ignore: [/pattern/] } })`.
 */
const PIXEL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="40"><rect width="200" height="40" fill="#f6821f"/></svg>';

/**
 * `goto` and `reload` that return once the page's code has run (`data-hydrated` on <html>, set by
 * apps/site/src/components/SiteShell.tsx), as a person sees it: the buttons of the prerendered HTML do
 * nothing before that. A test that names `waitUntil` looks at the HTML alone, so it waits for what
 * it names.
 */
const afterHydration = (page: Page) => {
  const goto = page.goto.bind(page);
  const reload = page.reload.bind(page);
  const ready = () => page.waitForSelector("html[data-hydrated]", { state: "attached" });
  page.goto = async (url, options) => {
    // Firefox drops a navigation that starts while the one before it is still settling, and says
    // NS_BINDING_ABORTED or NS_ERROR_FAILURE; the person would just load the page again. A page
    // that cannot be had fails the second time too.
    const response = await goto(url, options).catch((error: unknown) => {
      if (
        !/NS_BINDING_ABORTED|NS_ERROR_FAILURE|<unknown error>|interrupted by another navigation/.test(
          String(error),
        )
      )
        throw error;
      return goto(url, options);
    });
    if (options?.waitUntil === undefined) await ready();
    return response;
  };
  page.reload = async (options) => {
    const response = await reload(options);
    if (options?.waitUntil === undefined) await ready();
    return response;
  };
};

export const test = base.extend<{
  expected: { ignore: RegExp[] };
  external: string[];
  problems: undefined;
}>({
  expected: [{ ignore: [] }, { option: true }],
  context: async ({ context }, use) => {
    context.pages().forEach(afterHydration);
    context.on("page", afterHydration);
    await use(context);
  },
  // Whatever the page asks of another site, which the tests answer themselves: they run offline,
  // and a page of this site asks for the Deploy to Cloudflare button's picture and nothing else.
  external: [
    async ({ context, baseURL }, use) => {
      const asked: string[] = [];
      await context.route(
        (url) => url.origin !== new URL(baseURL ?? "http://127.0.0.1").origin,
        (route) => {
          asked.push(route.request().url());
          return route.fulfill({ contentType: "image/svg+xml", body: PIXEL });
        },
      );
      await use(asked);
    },
    { auto: true },
  ],
  problems: [
    async ({ page, expected, browserName }, use) => {
      const found: string[] = [];
      const pending: Promise<void>[] = [];
      page.on("console", (message) => {
        // The hero's WebGL canvas, in a headless browser with no GPU, makes the driver or the
        // browser say so: the light is then left out, which is what the page does.
        if (/GL Driver Message|Failed to create WebGL context/.test(message.text())) return;
        // Firefox logs a font it was still loading when the visitor moved on (NS_BINDING_ABORTED).
        if (/downloadable font: download failed .* status=2152398850/.test(message.text())) return;
        // Firefox's own periodic sweep of sites that were visited without a click says so on
        // whatever page is open when it runs, and the address is the test server's: it is no
        // message of the page, and it appears at random on a busy machine.
        if (/has been classified as a bounce tracker/.test(message.text())) return;
        // Firefox checks a MathML element's children as its HTML parser builds it: when a network
        // chunk ends inside a `<msup>` after its first child, it reports the element it has so far
        // ("Incorrect number of children for <msup/> tag.") although the page's markup is valid.
        // Serving /docs/writing/diagrams in two chunks split after `<msup><mi>e</mi>` gives the
        // message every time, with every script removed too, and the same HTML in one chunk never
        // does; each `<msup>` has two children once the page is read. `mathml.spec.ts` checks the
        // number of children of every such element of every page, so a real error still fails.
        if (
          browserName === "firefox" &&
          /Invalid markup: Incorrect number of children for <msup\/> tag\./.test(message.text())
        )
          return;
        // A hint the browser logs when a page was kept open longer than it needed the part it had asked for early.
        if (
          /was preloaded using link preload but not used within a few seconds/.test(message.text())
        )
          return;
        if (message.type() === "error" || message.type() === "warning") {
          // A logged object reads "JSHandle@object"; what it is says what went wrong.
          const line = Promise.all(
            message
              .args()
              .map((argument) =>
                argument
                  .evaluate((value) =>
                    value instanceof Error ? `${value.name}: ${value.message}` : String(value),
                  )
                  .catch(() => "?"),
              ),
          ).then((parts) => `console.${message.type()}: ${message.text()} ${parts.join(" | ")}`);
          pending.push(
            line.then((text) => {
              // Firefox logs a part of the page (a chunk of code) that it was still loading when the
              // visitor moved on. A part that cannot be had still shows as a failed request or as an
              // answer of 400 or more.
              if (
                !/error loading dynamically imported module|Importing a module script failed|Loading failed for the module with source/.test(
                  text,
                )
              )
                found.push(text);
            }),
          );
        }
      });
      page.on("pageerror", (error) => {
        // WebKit throws the load event itself when a part of the page is dropped for the same reason.
        if (error.message === "[object Event]") return;
        // WebKit reports a resize that settled after a layout pass (the menu opening, a language
        // change). It is a notice of the browser, not an error of the page; nothing was lost.
        if (
          /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/.test(
            error.message,
          )
        )
          return;
        // Firefox, with a part of the page dropped as above, hydrates a boundary on the client
        // instead (React error 422); a mismatch of the HTML itself shows in the other browsers too.
        if (browserName === "firefox" && /React error #422/.test(error.message)) return;
        found.push(`pageerror: ${error.message}`);
      });
      page.on("requestfailed", (request) => {
        const reason = request.failure()?.errorText ?? "";
        // Firefox fails a page's own request with NS_ERROR_FAILURE when the next navigation starts
        // before the answer is in; a person simply loads the page again.
        if (
          browserName === "firefox" &&
          reason === "NS_ERROR_FAILURE" &&
          request.isNavigationRequest()
        )
          return;
        // A request the browser drops because the visitor moved on is no failure of the site.
        if (
          !reason.includes("ERR_ABORTED") &&
          reason !== "NS_BINDING_ABORTED" &&
          reason !== "<unknown error>" &&
          reason !== "cancelled" &&
          // WebKit's words for it.
          reason !== "Load request cancelled" &&
          reason !== "Frame load interrupted"
        ) {
          found.push(`requestfailed: ${request.url()} ${reason}`);
        }
      });
      page.on("response", (response) => {
        if (response.status() >= 400) found.push(`HTTP ${response.status()}: ${response.url()}`);
      });
      await use(undefined);
      await Promise.all(pending);
      expect(
        found.filter((line) => !expected.ignore.some((pattern) => pattern.test(line))),
      ).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
