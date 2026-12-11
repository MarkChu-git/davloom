import { act, use } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getRouter } from "../router";
import { loadSource } from "./docs";
import { STAY_CHECK_MS } from "./leaving";
import { loadDocRoute, preloadLink } from "./load";
import { DOC_PAGES } from "./nav";

// A page's text that cannot be fetched on a move: the browser asks for the whole page instead.
vi.mock("./docs", async (original) => ({
  ...(await original<typeof import("./docs")>()),
  loadSource: vi.fn(() => Promise.reject(new Error("offline"))),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.mocked(loadSource).mockClear();
});

const page = DOC_PAGES[1];
if (page === undefined) throw new Error("The documentation has fewer than two pages");

describe("a move to a page whose text does not load", () => {
  it("goes to the whole page from the server, with its fragment", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    const move = loadDocRoute(page, "en", { preload: false, href: "/docs/x#part" });
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/docs/x#part"));
    // The move in this window waits for the browser to leave.
    const settled = await Promise.race([move.then(() => "settled"), Promise.resolve("waiting")]);
    expect(settled).toBe("waiting");
  });

  it("does not send the reader back when the page is going away", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    window.dispatchEvent(new Event("pagehide"));
    const move = loadDocRoute(page, "en", { preload: false, href: "/docs/x" });
    await vi.waitFor(() => expect(loadSource).toHaveBeenCalled());
    const settled = await Promise.race([
      move.then(() => "settled"),
      new Promise((resolve) => setTimeout(() => resolve("waiting"), 50)),
    ]);
    // The move waits for the browser to leave, as on any failure, and sends no one anywhere.
    expect(settled).toBe("waiting");
    expect(assign).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("pageshow"));
  });

  it("goes to the whole page after a moment when the browser started to leave but stayed", async () => {
    vi.useFakeTimers();
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    vi.mocked(loadSource).mockImplementationOnce(() => {
      // A link that downloads a file: the browser starts to leave, and the page stays.
      window.dispatchEvent(new Event("beforeunload"));
      return Promise.reject(new Error("offline"));
    });
    void loadDocRoute(page, "en", { preload: false, href: "/docs/x" });
    await vi.advanceTimersByTimeAsync(STAY_CHECK_MS - 1);
    expect(assign).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(assign).toHaveBeenCalledWith("/docs/x");
    vi.useRealTimers();
  });

  it("leaves a preload that failed to the move itself", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    await expect(loadDocRoute(page, "en", { preload: true, href: "/docs/x" })).rejects.toThrow(
      "offline",
    );
    expect(assign).not.toHaveBeenCalled();
  });
});

/** The page as the server wrote it. */
const Page = () => <main>The prerendered text.</main>;

describe("a prerendered page whose text does not load before it hydrates", () => {
  it("is kept as the server wrote it: the router's hydration never settles", async () => {
    window.history.replaceState(null, "", "/docs/quickstart");
    const hydration = getRouter().options.hydrate?.({});
    window.history.replaceState(null, "", "/");
    // What TanStack Start does with it: the root waits for it before it renders the page.
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Page />);
    document.body.append(container);
    const errors: unknown[] = [];
    const App = () => {
      use(Promise.resolve(hydration));
      return <Page />;
    };
    const root = hydrateRoot(container, <App />, {
      onUncaughtError: (error) => errors.push(error),
      onRecoverableError: (error) => errors.push(error),
    });
    await vi.waitFor(() => expect(loadSource).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(container.innerHTML).toBe("<main>The prerendered text.</main>");
    expect(errors).toEqual([]);
    const settled = await Promise.race([
      Promise.resolve(hydration).then(
        () => "settled",
        () => "rejected",
      ),
      new Promise((resolve) => setTimeout(() => resolve("waiting"), 50)),
    ]);
    expect(settled).toBe("waiting");
    act(() => root.unmount());
    container.remove();
  });
});

describe("a move whose page's text fails after the reader moved on", () => {
  it("leaves the reader on the page they moved to", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    const controller = new AbortController();
    const move = loadDocRoute(page, "en", {
      preload: false,
      href: "/docs/b",
      signal: controller.signal,
    });
    controller.abort();
    // It fails as it is, so the router never commits it.
    await expect(move).rejects.toThrow("offline");
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("a link a reader points at whose page's text does not load", () => {
  it("does nothing the reader sees, and leaves the text to load again on the move", async () => {
    const link = document.createElement("a");
    link.href = "/docs/quickstart";
    expect(() => preloadLink(link)).not.toThrow();
    await vi.waitFor(() => expect(loadSource).toHaveBeenCalledTimes(1));
  });
});
