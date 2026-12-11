import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSource } from "./docs";
import { loadDocRoute, loadForHydration, preloadLink } from "./load";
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

  it("leaves a preload that failed to the move itself", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    await expect(loadDocRoute(page, "en", { preload: true, href: "/docs/x" })).rejects.toThrow(
      "offline",
    );
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("a prerendered page whose text does not load before it hydrates", () => {
  it("asks for it once more, then gives up, which leaves the prerendered page as it is", async () => {
    await expect(loadForHydration("/docs/quickstart")).rejects.toThrow("offline");
    expect(loadSource).toHaveBeenCalledTimes(2);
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
