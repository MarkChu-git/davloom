import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openSite, setUpSite } from "../testing";

setUpSite();
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("the frame of a page of the documentation", () => {
  it("shows where the page is: the documentation, its group, then the page", async () => {
    await openSite("/docs/deployment/docker");
    const trail = screen.getByRole("navigation", { name: "You are here" });
    const crumbs = within(trail)
      .getAllByRole("listitem")
      .map((item) => item.textContent?.replace(/^\//, ""));
    expect(crumbs).toEqual(["Documentation", "Install and run", "Docker"]);
    expect(within(trail).getByRole("link", { name: "Documentation" }).getAttribute("href")).toBe(
      "/docs",
    );
    expect(within(trail).getByText("Docker").closest("[aria-current]")).not.toBeNull();
  });

  it("writes the trail in Chinese, with the links in Chinese", async () => {
    await openSite("/zh/docs/deployment/docker");
    const trail = screen.getByRole("navigation", { name: "当前位置" });
    expect(within(trail).getByRole("link", { name: "文档" }).getAttribute("href")).toBe("/zh/docs");
  });

  it("copies the Markdown of the page and says so", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await openSite("/docs/quickstart");
    fireEvent.click(screen.getByRole("button", { name: "Copy page as Markdown" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Copied to clipboard" })).toBeDefined(),
    );
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("# Setup guide"));
  });

  it("takes the word back after two seconds", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await openSite("/docs/quickstart");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.click(screen.getByRole("button", { name: "Copy page as Markdown" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Copied to clipboard" })).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Copy page as Markdown" })).toBeDefined();
  });

  it("leaves the button as it was when the browser refuses the clipboard", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await openSite("/docs/quickstart");
    fireEvent.click(screen.getByRole("button", { name: "Copy page as Markdown" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Copy page as Markdown" })).toBeDefined();
  });

  it("offers the page as a Markdown file and to two assistants", async () => {
    await openSite("/zh/docs/quickstart");
    // The rows of the menu load apart; React shows them once an update inside `act` has run.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "询问 AI 或查看源码" }));
    });
    const file = await screen.findByRole(
      "link",
      { name: "查看本页 Markdown 源码" },
      { timeout: 4000 },
    );
    expect(file.getAttribute("href")).toBe("/zh/docs/quickstart.md");
    const claude = screen.getByRole("link", { name: "向 Claude 询问本页" });
    expect(claude.getAttribute("href")).toMatch(
      /^https:\/\/claude\.ai\/new\?q=Read\+https%3A%2F%2Fdavloom\.hanyang\.app%2Fzh%2Fdocs%2Fquickstart\.md/,
    );
    expect(screen.getByRole("link", { name: "向 ChatGPT 询问本页" }).getAttribute("href")).toMatch(
      /^https:\/\/chatgpt\.com\/\?prompt=Read\+https%3A%2F%2Fdavloom\.hanyang\.app%2Fzh%2Fdocs%2Fquickstart\.md\+so\+I\+can\+ask\+questions\+about\+it\.&hints=search$/,
    );
  });

  it("puts a logo before each item of the menu, hidden from assistive technology", async () => {
    await openSite("/docs/quickstart");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ask AI or view source" }));
    });
    await screen.findByRole("link", { name: "View page as Markdown" }, { timeout: 4000 });
    const items = [
      "View page as Markdown",
      "Ask Claude about this page",
      "Ask ChatGPT about this page",
    ].map((name) => screen.getByRole("link", { name }));
    expect(items.map((item) => item.textContent)).toEqual([
      "View page as Markdown",
      "Ask Claude about this page",
      "Ask ChatGPT about this page",
    ]);
    const paths = items.map((item) => {
      const svg = item.querySelector("svg");
      expect(svg).not.toBeNull();
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
      expect(svg?.getAttribute("fill")).toBe("currentColor");
      expect(svg?.querySelector("path")?.getAttribute("d")?.length).toBeGreaterThan(100);
      return svg?.querySelector("path")?.getAttribute("d");
    });
    expect(new Set(paths).size).toBe(3);
  });

  it("links to a new issue that names the page", async () => {
    await openSite("/docs/security");
    const href =
      screen.getByRole("link", { name: "Report a problem with this page" }).getAttribute("href") ??
      "";
    const url = new URL(href);
    expect(url.pathname).toBe("/MarkChu-git/davloom/issues/new");
    expect(url.searchParams.get("title")).toBe("Docs: Security");
    expect(url.searchParams.get("body")).toContain("https://davloom.hanyang.app/docs/security");
  });

  it("says when the page last changed, once the build knows", async () => {
    vi.stubGlobal("DAVLOOM_DOC_DATES", { "docs/security.md": "2026-12-07T10:00:00+08:00" });
    await openSite("/docs/security");
    expect(screen.getByText("Last updated Dec 7, 2026")).toBeDefined();
  });

  it("says it in Chinese", async () => {
    vi.stubGlobal("DAVLOOM_DOC_DATES", {
      "apps/site/content/zh-CN/docs/security.md": "2026-12-07T10:00:00+08:00",
    });
    await openSite("/zh/docs/security");
    expect(screen.getByText("最后更新于 2026年12月7日")).toBeDefined();
  });

  it("says nothing of a date it does not have", async () => {
    await openSite("/docs/security");
    expect(screen.queryByText(/Last updated/)).toBeNull();
  });

  it("has the table of contents above the text too, for a window with no room beside it", async () => {
    await openSite("/docs/quickstart");
    expect(screen.getAllByText("Sections on this page")).toHaveLength(2);
  });

  it("folds that table of contents into one button that opens and closes its list", async () => {
    await openSite("/docs/quickstart");
    const bar = screen.getByRole("button", { name: "Sections on this page" });
    expect(bar.getAttribute("aria-expanded")).toBe("false");
    const list = document.getElementById(bar.getAttribute("aria-controls") ?? "");
    if (list === null) throw new Error("the button controls nothing");
    fireEvent.click(bar);
    expect(bar.getAttribute("aria-expanded")).toBe("true");
    expect(
      within(list)
        .getAllByRole("link")
        .every((link) => link.getAttribute("href")?.startsWith("#")),
    ).toBe(true);
    fireEvent.click(bar);
    expect(bar.getAttribute("aria-expanded")).toBe("false");
  });
});
