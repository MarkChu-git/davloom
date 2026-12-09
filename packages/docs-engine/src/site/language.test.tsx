import { afterEach, describe, expect, it, vi } from "vitest";
import { tinyNav } from "./fixture";

const { rememberLanguage, LANGUAGE_STORAGE_KEY } = tinyNav.locales;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("remembering the language", () => {
  it("stores the choice where the first-paint script reads it", () => {
    localStorage.clear();
    rememberLanguage("pt-BR");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("pt-BR");
    rememberLanguage("en");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
  });

  it("keeps nothing for a tag the site has no language for", () => {
    localStorage.clear();
    rememberLanguage("fr");
    rememberLanguage("constructor");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
  });

  it("does nothing when storage is off", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage is off");
    });
    expect(() => rememberLanguage("pt-BR")).not.toThrow();
  });
});
