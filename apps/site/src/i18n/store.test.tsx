import { afterEach, describe, expect, it, vi } from "vitest";
import { LANGUAGE_STORAGE_KEY } from "./locale";
import { rememberLanguage } from "./store";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("remembering the language", () => {
  it("stores the choice where the first-paint script reads it", () => {
    localStorage.clear();
    rememberLanguage("zh-CN");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("zh-CN");
    rememberLanguage("en");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
  });

  it("does nothing when storage is off", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage is off");
    });
    expect(() => rememberLanguage("zh-CN")).not.toThrow();
  });
});
