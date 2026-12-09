import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The store reads the stored mode when it is made, so each test makes a fresh one from a fresh module.
const load = async () => {
  vi.resetModules();
  const { createAppearance } = await import("./appearance");
  const appearance = createAppearance("davloom-appearance");
  return {
    useAppearanceMode: appearance.useMode,
    setAppearanceMode: appearance.setMode,
    APPEARANCE_SCRIPT: appearance.script,
  };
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

  it("puts the stored mode back when hydration removes it, and leaves a page with none alone", async () => {
    const { APPEARANCE_SCRIPT } = await load();
    const html = document.documentElement;
    localStorage.setItem("davloom-appearance", "light");
    // oxlint-disable-next-line typescript/no-implied-eval -- runs the script the page inlines in <head>
    new Function(APPEARANCE_SCRIPT)();
    html.removeAttribute("data-theme");
    html.style.colorScheme = "";
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(html.getAttribute("data-theme")).toBe("light");
    expect(html.style.colorScheme).toBe("light");
    // A choice made later reaches the page: the store writes it before the observer looks.
    localStorage.setItem("davloom-appearance", "dark");
    html.setAttribute("data-theme", "dark");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(html.getAttribute("data-theme")).toBe("dark");
    localStorage.removeItem("davloom-appearance");
    html.removeAttribute("data-theme");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(html.getAttribute("data-theme")).toBeNull();
  });

  it("runs without storage, and installs nothing", async () => {
    const { APPEARANCE_SCRIPT } = await load();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage is off");
    });
    // oxlint-disable-next-line typescript/no-implied-eval -- runs the script the page inlines in <head>
    expect(() => new Function(APPEARANCE_SCRIPT)()).not.toThrow();
  });
});

const changeElsewhere = (value: string | null) => {
  if (value === null) localStorage.removeItem("davloom-appearance");
  else localStorage.setItem("davloom-appearance", value);
  window.dispatchEvent(new StorageEvent("storage", { key: "davloom-appearance", newValue: value }));
};

describe("a choice made in another tab", () => {
  it.each([
    ["dark", "dark", "dark"],
    ["light", "light", "light"],
    [null, "system", ""],
  ])("takes %j: the mode is %s and the color scheme %j", async (value, mode, scheme) => {
    localStorage.setItem("davloom-appearance", value === "light" ? "dark" : "light");
    const { useAppearanceMode } = await load();
    const Probe = probe(useAppearanceMode);
    render(<Probe />);
    act(() => changeElsewhere(value));
    expect(screen.getByText(mode)).toBeDefined();
    expect(document.documentElement.style.colorScheme).toBe(scheme);
  });

  it("takes a storage that was cleared", async () => {
    localStorage.setItem("davloom-appearance", "dark");
    const { useAppearanceMode } = await load();
    const Probe = probe(useAppearanceMode);
    render(<Probe />);
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(screen.getByText("system")).toBeDefined();
  });

  it("ignores the other keys", async () => {
    localStorage.setItem("davloom-appearance", "dark");
    const { useAppearanceMode } = await load();
    const Probe = probe(useAppearanceMode);
    render(<Probe />);
    localStorage.setItem("davloom-appearance", "light");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "davloom-site-language" }));
    });
    expect(screen.getByText("dark")).toBeDefined();
  });
});
