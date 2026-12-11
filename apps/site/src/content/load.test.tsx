import { afterEach, describe, expect, it, vi } from "vitest";
import { getRouter } from "../router";
import { hasSource } from "./docs";
import { loadForHydration, preloadLink } from "./load";
import { pageBySlug } from "./nav";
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
    await getRouter().options.hydrate?.({});
    expect(load).toHaveBeenCalledWith("apps/site/content/writing-mdx.mdx");
    window.history.replaceState(null, "", "/");
  });
});

const page = (slug: string) => {
  const found = pageBySlug(slug);
  if (found === undefined) throw new Error(`No page ${slug}`);
  return found;
};

describe("the text of a page of the documentation", () => {
  it("loads before a prerendered page hydrates, in the page's language and no other", async () => {
    await loadForHydration("/zh/docs/deployment/docker");
    expect(hasSource(page("deployment/docker"), "zh-CN")).toBe(true);
    expect(hasSource(page("deployment/docker"), "en")).toBe(false);
  });

  it("loads for no page that is not of the documentation", async () => {
    await loadForHydration("/");
    await loadForHydration("/reference/get-keys");
    expect(hasSource(page("deployment/cloudflare"), "en")).toBe(false);
  });

  it("starts loading when a reader points at a link to the page, and not for another site", async () => {
    const link = document.createElement("a");
    link.href = "/docs/deployment/migration#steps";
    preloadLink(link);
    const away = document.createElement("a");
    away.href = "https://example.com/docs/security";
    preloadLink(away);
    await vi.waitFor(() => expect(hasSource(page("deployment/migration"), "en")).toBe(true));
    expect(hasSource(page("security"), "en")).toBe(false);
  });
});
