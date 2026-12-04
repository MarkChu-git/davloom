import { RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../i18n/messages/en";
import { zhCN } from "../i18n/messages/zh-CN";
import { getRouter } from "../router";

// See routes.test.tsx: a canceled animation's `finished` promise rejects, and happy-dom leaves the
// rejection unhandled.
// oxlint-disable-next-line typescript/unbound-method -- called below with the animation as `this`
const cancelAnimation = Animation.prototype.cancel;
function cancelHandled(this: Animation): void {
  this.finished.catch(() => undefined);
  cancelAnimation.call(this);
}

beforeEach(() => {
  Animation.prototype.cancel = cancelHandled;
  vi.stubEnv("DEV", false);
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const openSite = async (href: string) => {
  window.history.replaceState(null, "", href);
  const router = getRouter();
  await router.load();
  render(<RouterProvider router={router} />);
  return router;
};

describe.each([
  ["/404", en, "/", "/docs", "/reference"],
  ["/zh/404", zhCN, "/zh", "/zh/docs", "/zh/reference"],
  ["/no/such/page", en, "/", "/docs", "/reference"],
  ["/zh/no/such/page", zhCN, "/zh", "/zh/docs", "/zh/reference"],
  ["/docs/no-such-page", en, "/", "/docs", "/reference"],
  ["/zh/reference/no-such-operation", zhCN, "/zh", "/zh/docs", "/zh/reference"],
  ["/xx/docs", en, "/", "/docs", "/reference"],
] as const)("the page for %s", (path, words, home, docs, reference) => {
  it("says the page is not there, in the language of the address", async () => {
    await openSite(path);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(words["notFound.title"]);
    expect(screen.getByText(words["notFound.body"])).toBeDefined();
    expect(document.documentElement.lang).toBe(path.startsWith("/zh") ? "zh-CN" : "en");
  });

  it("offers the way back: the home page, the documentation and the API reference", async () => {
    await openSite(path);
    const main = screen.getByRole("main");
    expect(
      within(main).getByRole("link", { name: words["notFound.home"] }).getAttribute("href"),
    ).toBe(home);
    expect(
      within(main).getByRole("link", { name: words["nav.documentation"] }).getAttribute("href"),
    ).toBe(docs);
    expect(
      within(main).getByRole("link", { name: words["nav.apiReference"] }).getAttribute("href"),
    ).toBe(reference);
  });
});

describe("the prerendered 404 page", () => {
  it.each([
    ["/404", "Page not found | Davloom"],
    ["/zh/404", "找不到这个页面 | Davloom"],
  ])(
    "%s has its own title once it runs, and nothing of its own in the head",
    async (path, title) => {
      const router = await openSite(path);
      await waitFor(() => expect(document.title).toBe(title));
      // The head is the root's, as the head of an address that matches no route is.
      const meta = router.state.matches.flatMap((match) => match.meta ?? []);
      expect(meta.some((entry) => entry && "name" in entry && entry.name === "robots")).toBe(false);
    },
  );
});
