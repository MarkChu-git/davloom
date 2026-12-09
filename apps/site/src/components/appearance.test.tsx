import { afterEach, describe, expect, it } from "vitest";
import {
  APPEARANCE_SCRIPT,
  APPEARANCE_STORAGE_KEY,
  setAppearanceMode,
  useAppearanceMode,
} from "./appearance";

afterEach(() => {
  localStorage.clear();
  setAppearanceMode("system");
});

describe("the site's color mode", () => {
  it("is kept under the key the Dashboard uses, so a choice carries from one to the other", () => {
    expect(APPEARANCE_STORAGE_KEY).toBe("davloom-appearance");
    setAppearanceMode("dark");
    expect(localStorage.getItem("davloom-appearance")).toBe("dark");
  });

  it("has a script for <head> that reads that same key", () => {
    expect(APPEARANCE_SCRIPT).toContain('"davloom-appearance"');
  });

  it("is the engine's hook, which the page and the screenshots read", () => {
    expect(typeof useAppearanceMode).toBe("function");
  });
});
