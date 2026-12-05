import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LANGUAGE_NAMES,
  LANGUAGE_SCRIPT,
  LANGUAGE_STORAGE_KEY,
  LOCALES,
  applyLanguage,
  localeOfPath,
  localeOfSegment,
  withLocale,
  withoutLocale,
} from "./locale";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the language of an address", () => {
  it.each([
    ["/", "en"],
    ["/docs", "en"],
    ["/docs/zh", "en"],
    ["/zhuang", "en"],
    ["/zh", "zh-CN"],
    ["/zh/", "zh-CN"],
    ["/zh/docs/quickstart", "zh-CN"],
  ])("%s is in %s", (path, locale) => {
    expect(localeOfPath(path)).toBe(locale);
  });

  it.each([
    [undefined, "en"],
    ["zh", "zh-CN"],
    ["fr", undefined],
    ["docs", undefined],
    ["", undefined],
  ])("reads the segment %j as %j", (segment, locale) => {
    expect(localeOfSegment(segment)).toBe(locale);
  });

  it.each([
    ["/", "en", "/"],
    ["/", "zh-CN", "/zh"],
    ["/docs", "en", "/docs"],
    ["/docs/quickstart", "zh-CN", "/zh/docs/quickstart"],
    ["/reference/get-keys", "zh-CN", "/zh/reference/get-keys"],
  ])("puts %s in %s as %s", (path, locale, expected) => {
    expect(withLocale(path, locale === "en" ? "en" : "zh-CN")).toBe(expected);
  });

  it.each([
    ["/", "/"],
    ["/docs", "/docs"],
    ["/zh", "/"],
    ["/zh/", "/"],
    ["/zh/docs/quickstart", "/docs/quickstart"],
    // Slashes after the language are not a way to another host.
    ["/zh//evil.example/x", "/evil.example/x"],
    ["/zh///evil.example", "/evil.example"],
    ["/zh/\\evil.example", "/evil.example"],
  ])("takes the language out of %s: %s", (path, expected) => {
    expect(withoutLocale(path)).toBe(expected.replace(/^\/$/, "/"));
  });

  it("goes there and back for every language and path", () => {
    for (const path of ["/", "/docs", "/docs/deployment/docker", "/reference/post-keys"]) {
      for (const locale of LOCALES) {
        const there = withLocale(path, locale);
        expect(localeOfPath(there)).toBe(locale);
        expect(withoutLocale(there)).toBe(path);
      }
    }
  });
});

describe("the languages", () => {
  it("name themselves in their own words", () => {
    expect(LANGUAGE_NAMES).toEqual({ en: "English", "zh-CN": "简体中文" });
  });
});

/** Runs the first-paint script as a page at `path` with a stored choice and browser languages. */
const visit = (
  path: string,
  stored: string | null,
  languages: readonly string[],
  options: { search?: string; hash?: string; storage?: "off"; languageOnly?: boolean } = {},
) => {
  const replace = vi.fn();
  vi.stubGlobal("location", {
    pathname: path,
    search: options.search ?? "",
    hash: options.hash ?? "",
    replace,
  });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => {
      if (options.storage === "off") throw new Error("storage is off");
      return key === LANGUAGE_STORAGE_KEY ? stored : null;
    },
  });
  vi.stubGlobal(
    "navigator",
    options.languageOnly === true
      ? { languages: [], language: languages[0] }
      : { languages, language: languages[0] },
  );
  applyLanguage(LANGUAGE_STORAGE_KEY);
  return replace.mock.calls.map((call) => call[0]);
};

describe("the script that takes a reader to their language", () => {
  it.each([
    // A stored choice wins over the browser, in either direction.
    ["/docs/quickstart", "zh-CN", ["en-US"], ["/zh/docs/quickstart"]],
    ["/", "zh-CN", ["en-US"], ["/zh"]],
    ["/zh/docs/quickstart", "en", ["zh-CN"], ["/docs/quickstart"]],
    ["/zh", "en", ["zh-CN"], ["/"]],
    // An address with extra slashes stays on this site: never `//host`, which leaves it.
    ["/zh//evil.example/x", "en", ["zh-CN"], ["/evil.example/x"]],
    ["/zh///evil.example", "en", ["zh-CN"], ["/evil.example"]],
    // Nothing stored: a browser that prefers Chinese is taken to the Chinese page ...
    ["/docs", null, ["zh-CN", "en"], ["/zh/docs"]],
    ["/", null, ["zh-TW"], ["/zh"]],
    ["/docs", null, ["fr", "zh-Hant-HK"], ["/zh/docs"]],
    ["/docs", null, ["zh"], ["/zh/docs"]],
    ["/docs", null, ["ZH-cn"], ["/zh/docs"]],
    // ... and any other is left where it is, on a Chinese page too.
    ["/docs", null, ["en-US", "en"], []],
    ["/docs", null, ["zhuang"], []],
    ["/zh/docs", null, ["en-US"], []],
    // Already there.
    ["/zh/docs", "zh-CN", ["en-US"], []],
    ["/docs", "en", ["zh-CN"], []],
    ["/zh/docs", null, ["zh-CN"], []],
    // A stored value no language has counts as nothing stored.
    ["/docs", "fr", ["zh-CN"], ["/zh/docs"]],
  ])("on %s with %j stored and %j preferred goes to %j", (path, stored, languages, expected) => {
    expect(visit(path, stored, languages)).toEqual(expected);
  });

  it("keeps the query and the anchor", () => {
    expect(visit("/docs/api", "zh-CN", ["en"], { search: "?a=1", hash: "#errors" })).toEqual([
      "/zh/docs/api?a=1#errors",
    ]);
  });

  it("follows the browser when storage is off, and reads a lone `language`", () => {
    expect(visit("/docs", null, ["zh-CN"], { storage: "off" })).toEqual(["/zh/docs"]);
    expect(visit("/docs", null, ["zh-CN"], { languageOnly: true })).toEqual(["/zh/docs"]);
    expect(visit("/docs", null, [], { languageOnly: true })).toEqual([]);
  });

  it("is a script the browser can run on its own, and never throws", () => {
    expect(LANGUAGE_SCRIPT.startsWith("try{(function applyLanguage")).toBe(true);
    expect(LANGUAGE_SCRIPT.endsWith("}")).toBe(true);
    vi.stubGlobal("location", undefined);
    // oxlint-disable-next-line typescript/no-implied-eval -- runs the script the page inlines in <head>
    expect(() => new Function(LANGUAGE_SCRIPT)()).not.toThrow();
  });
});
