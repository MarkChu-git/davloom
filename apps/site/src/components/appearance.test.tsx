import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The store reads the stored mode when the module loads, so each test loads a fresh module.
const load = async () => {
  vi.resetModules();
  return import("./appearance");
};

/** What `useAppearanceMode` answers, as text. */
const probe = (useAppearanceMode: () => string) => () => <i>{useAppearanceMode()}</i>;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("style");
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the stored color mode", () => {
  it.each([
    ["light", "light"],
    ["dark", "dark"],
    ["system", "system"],
    ["sepia", "system"],
    [null, "system"],
  ])("reads %j as %s", async (stored, mode) => {
    if (stored !== null) localStorage.setItem("davloom-appearance", stored);
    const { useAppearanceMode } = await load();
    const Probe = probe(useAppearanceMode);
    // The prerender has no storage, so its snapshot is always "system"; the browser's is the mode.
    expect(renderToString(<Probe />)).toContain("system");
    render(<Probe />);
    expect(screen.getByText(mode)).toBeDefined();
  });

  it("reads 'system' when storage throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage is off");
    });
    const { useAppearanceMode } = await load();
    const Probe = probe(useAppearanceMode);
    render(<Probe />);
    expect(screen.getByText("system")).toBeDefined();
  });

  it("writes the choice, sets the color scheme and forgets it for 'system'", async () => {
    const { setAppearanceMode } = await load();
    setAppearanceMode("dark");
    expect(localStorage.getItem("davloom-appearance")).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    setAppearanceMode("light");
    expect(localStorage.getItem("davloom-appearance")).toBe("light");
    setAppearanceMode("system");
    expect(localStorage.getItem("davloom-appearance")).toBeNull();
    expect(document.documentElement.style.colorScheme).toBe("");
  });

  it("keeps the choice for the page when storage is off", async () => {
    const { setAppearanceMode } = await load();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage is off");
    });
    expect(() => setAppearanceMode("dark")).not.toThrow();
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });

  it("has a script that puts the stored mode on <html> before the first paint", async () => {
    const { APPEARANCE_SCRIPT } = await load();
    localStorage.setItem("davloom-appearance", "dark");
    // oxlint-disable-next-line typescript/no-implied-eval -- runs the script the page inlines in <head>
    new Function(APPEARANCE_SCRIPT)();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem("davloom-appearance", "sepia");
    // oxlint-disable-next-line typescript/no-implied-eval -- runs the script the page inlines in <head>
    new Function(APPEARANCE_SCRIPT)();
    expect(document.documentElement.getAttribute("data-theme")).toBeNull();
  });
});
