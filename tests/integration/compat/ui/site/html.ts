import type { APIRequestContext } from "@playwright/test";
import { Window, type Document, type Element } from "happy-dom";
import { expect } from "./fixtures";

// For a spec that asks one question of the HTML a page is served with: it asks for the page with
// `request.get` and reads the answer as a document, with no browser, no navigation and no wait for
// the page's code. One page costs a few milliseconds, so a test of one page stays far inside its
// budget on a busy machine. What needs a rendered page (the accessible name of a link, the
// layout, the script) stays in the browser.

/** Parses HTML as a browser does and hands the document to `read`. Nothing of the page runs. */
export const readHtml = async <T>(
  html: string,
  read: (document: Document) => T | Promise<T>,
): Promise<T> => {
  const window = new Window({
    settings: {
      disableJavaScriptEvaluation: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
      disableIframePageLoading: true,
      handleDisabledFileLoadingAsSuccess: true,
    },
  });
  try {
    const parsed = new window.DOMParser().parseFromString(html, "text/html");
    return await read(parsed);
  } finally {
    await window.happyDOM.close();
  }
};

/** Asks for the page, which must answer 200, and reads its HTML with `readHtml`. */
export const readPage = async <T>(
  request: APIRequestContext,
  path: string,
  read: (document: Document) => T | Promise<T>,
): Promise<T> => {
  const response = await request.get(path);
  expect(response.status(), `${path} answers 200`).toBe(200);
  return readHtml(await response.text(), read);
};

/**
 * What `selector` matches inside the page's main area, in the order of the document: the element
 * `<main>` or whatever has `role="main"`, as Playwright's `getByRole("main")` finds it.
 */
export const inMain = (document: Document, selector: string): Element[] => [
  ...new Set(
    [...document.querySelectorAll('main, [role="main"]')].flatMap((main) => [
      ...main.querySelectorAll(selector),
    ]),
  ),
];
