import { afterEach, describe, expect, it, vi } from "vitest";
import { getRouter } from "../router";
import { loadForHydration } from "./load";
import { mdxPages } from "./pages";

afterEach(() => vi.restoreAllMocks());

describe("what a prerendered page loads before it is hydrated", () => {
  it.each([
    ["an MDX page", "/docs/writing/mdx", "apps/site/content/writing-mdx.mdx"],
    ["an MDX page in Chinese", "/zh/docs/writing/mdx", "apps/site/content/zh-CN/writing-mdx.mdx"],
    ["a Markdown page", "/docs/quickstart", undefined],
    ["the landing page", "/", undefined],
    ["an address that is no page", "/docs/nothing-here", undefined],
  ])("is the script of %s, and only of one", async (_, path, file) => {
    const load = vi.spyOn(mdxPages, "load");
    await loadForHydration(path);
    if (file === undefined) expect(load).not.toHaveBeenCalled();
    else expect(load).toHaveBeenCalledWith(file);
  });

  it("is what the router waits for before it hydrates the page of the window", async () => {
    const load = vi.spyOn(mdxPages, "load");
    window.history.replaceState(null, "", "/docs/writing/mdx");
    await getRouter().options.hydrate?.(undefined);
    expect(load).toHaveBeenCalledWith("apps/site/content/writing-mdx.mdx");
    window.history.replaceState(null, "", "/");
  });
});
