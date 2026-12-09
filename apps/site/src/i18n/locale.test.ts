import { describe, expect, it } from "vitest";
import { site } from "../site";
import {
  DEFAULT_LOCALE,
  LANGUAGE_NAMES,
  LANGUAGE_SCRIPT,
  LANGUAGE_STORAGE_KEY,
  LOCALES,
  localeOfPath,
  localeOfSegment,
  withLocale,
  withoutLocale,
} from "./locale";

// The engine computes the addresses; these pin down what the site's own description gives them.
describe("the site's languages", () => {
  it("are English, with no segment, and Chinese, under /zh", () => {
    expect(LOCALES).toEqual(["en", "zh-CN"]);
    expect(DEFAULT_LOCALE).toBe("en");
    expect(LANGUAGE_NAMES).toEqual({ en: "English", "zh-CN": "简体中文" });
    expect(LANGUAGE_STORAGE_KEY).toBe("davloom-site-language");
    expect(site.languages.list.map((language) => language.segment)).toEqual(["", "zh"]);
  });

  it.each([
    ["/docs", "en", "/docs"],
    ["/zh/docs", "zh-CN", "/docs"],
    ["/zh", "zh-CN", "/"],
    ["/", "en", "/"],
    ["/zhx/docs", "en", "/zhx/docs"],
  ] as const)("read the address %s as %s with the path %s", (address, locale, path) => {
    expect(localeOfPath(address)).toBe(locale);
    expect(withoutLocale(address)).toBe(path);
    expect(withLocale(path, locale)).toBe(address);
  });

  it("give a route's segment its language, no segment the default one, or none", () => {
    expect(localeOfSegment("zh")).toBe("zh-CN");
    expect(localeOfSegment(undefined)).toBe("en");
    expect(localeOfSegment("fr")).toBeUndefined();
  });

  it("name the storage key and the languages in the inline script of every page", () => {
    expect(LANGUAGE_SCRIPT).toContain("davloom-site-language");
    expect(LANGUAGE_SCRIPT).toContain("zh-CN");
  });
});
