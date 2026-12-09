/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import * as fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyLanguage, createLocales, type DocsLanguage } from "./locales";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const EN: DocsLanguage = { tag: "en", segment: "", name: "English", ogLocale: "en_US" };
const ZH: DocsLanguage = { tag: "zh-CN", segment: "zh", name: "简体中文", ogLocale: "zh_CN" };
const DE: DocsLanguage = { tag: "de", segment: "de", name: "Deutsch", ogLocale: "de_DE" };
const PT: DocsLanguage = { tag: "pt-BR", segment: "br", name: "Português", ogLocale: "pt_BR" };

// A site of English and Chinese, as a site that hosts the engine today has them.
const KEY = "davloom-site-language";
const locales = createLocales({ default: "en", list: [EN, ZH], storageKey: KEY });
const {
  LOCALES,
  LANGUAGE_NAMES,
  LANGUAGE_SCRIPT,
  LANGUAGE_STORAGE_KEY,
  localeOfPath,
  localeOfSegment,
  withLocale,
  withoutLocale,
} = locales;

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

  it("know the key the choice is kept under, and which tags are theirs", () => {
    expect(LANGUAGE_STORAGE_KEY).toBe(KEY);
    expect(locales.isLocale("zh-CN")).toBe(true);
    expect(locales.isLocale("constructor")).toBe(false);
    expect(locales.isLocale("zh")).toBe(false);
    expect(locales.DEFAULT_LOCALE).toBe("en");
    expect(locales.ogLocaleOf("zh-CN")).toBe("zh_CN");
    expect(locales.ogLocaleOf("en")).toBe("en_US");
  });
});

describe("a site's list of languages", () => {
  const bad = (list: DocsLanguage[], fallback = "en") =>
    createLocales({ default: fallback, list, storageKey: "k" });

  it("is refused when it has no default, or two, or the default has a segment", () => {
    expect(() => bad([ZH])).toThrow("The default language must be listed, with no segment");
    expect(() => bad([EN, ZH], "zh-CN")).toThrow("The default language must be listed");
    expect(() => bad([EN, { ...ZH, segment: "" }])).toThrow("Exactly one language has no segment");
    expect(() => bad([{ ...EN, segment: "e" }, ZH])).toThrow("The default language must be listed");
  });

  it("is refused when a tag or a segment is used twice, or a segment is a path", () => {
    expect(() => bad([EN, ZH, ZH])).toThrow("The language zh-CN is listed twice");
    expect(() => bad([EN, ZH, { ...DE, segment: "zh" }])).toThrow('The segment "zh" of de');
    expect(() => bad([EN, { ...ZH, segment: "a/b" }])).toThrow('The segment "a/b" of zh-CN');
  });
});

describe("a site of three languages", () => {
  const three = createLocales({ default: "en", list: [EN, DE, PT], storageKey: "k" });

  it("reads each segment, and puts a path in each language", () => {
    expect(three.LOCALES).toEqual(["en", "de", "pt-BR"]);
    expect(three.localeOfSegment("br")).toBe("pt-BR");
    expect(three.localeOfSegment("pt")).toBeUndefined();
    expect(three.localeOfPath("/br/docs")).toBe("pt-BR");
    expect(three.localeOfPath("/de")).toBe("de");
    expect(three.withLocale("/docs", "pt-BR")).toBe("/br/docs");
    expect(three.withoutLocale("/de/docs/a")).toBe("/docs/a");
    expect(three.withoutLocale("/br//x.example")).toBe("/x.example");
  });

  it("goes there and back for every language and path, whatever the path holds", () => {
    const segment = fc.stringMatching(/^[a-z0-9._~-]{1,8}$/);
    fc.assert(
      fc.property(fc.array(segment, { maxLength: 4 }), (parts) => {
        const path = parts.length === 0 ? "/" : `/${parts.join("/")}`;
        for (const locale of three.LOCALES) {
          const there = three.withLocale(path, locale);
          // A path that starts with a language's own segment is the one case the segment cannot
          // tell apart from the language, in the default language.
          if (locale === "en" && three.localeOfPath(path) !== "en") continue;
          expect(three.localeOfPath(there)).toBe(locale);
          expect(three.withoutLocale(there)).toBe(path);
        }
      }),
      { numRuns: 500 },
    );
  });

  it("never leaves a path with a second slash at its start", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[/\\a-z]{0,12}$/), (rest) => {
        for (const prefix of ["/de", "/br"]) {
          expect(three.withoutLocale(prefix + rest).startsWith("//")).toBe(false);
        }
      }),
      { numRuns: 500 },
    );
  });
});

/** Runs the first-paint script as a page at `path` with a stored choice and browser languages. */
const visit = (
  path: string,
  stored: string | null,
  languages: readonly string[],
  options: {
    search?: string;
    hash?: string;
    storage?: "off";
    languageOnly?: boolean;
    list?: readonly DocsLanguage[];
    key?: string;
  } = {},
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
      return key === (options.key ?? LANGUAGE_STORAGE_KEY) ? stored : null;
    },
  });
  vi.stubGlobal(
    "navigator",
    options.languageOnly === true
      ? { languages: [], language: languages[0] }
      : { languages, language: languages[0] },
  );
  applyLanguage(options.key ?? LANGUAGE_STORAGE_KEY, options.list ?? [EN, ZH]);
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

  it("carries the site's key and languages and nothing else", () => {
    expect(LANGUAGE_SCRIPT).toContain(JSON.stringify(KEY));
    expect(LANGUAGE_SCRIPT).toContain('[{"tag":"en","segment":""},{"tag":"zh-CN","segment":"zh"}]');
    expect(LANGUAGE_SCRIPT).not.toContain("ogLocale");
  });

  describe("on a site of three languages", () => {
    const list = [EN, DE, PT];
    const go = (path: string, stored: string | null, preferred: string[]) =>
      visit(path, stored, preferred, { list, key: "k" });

    it.each([
      // The first language of the site's list that the browser lists, other than the default.
      ["/docs", null, ["fr", "pt-PT", "de"], ["/de/docs"]],
      ["/docs", null, ["pt-BR"], ["/br/docs"]],
      ["/", null, ["de-AT"], ["/de"]],
      ["/docs", null, ["en", "fr"], []],
      // From one language to another, the segment is swapped, not stacked.
      ["/de/docs/a", "pt-BR", ["de"], ["/br/docs/a"]],
      ["/br", "de", ["pt"], ["/de"]],
      ["/de//evil.example", "en", ["de"], ["/evil.example"]],
      ["/de//evil.example", "pt-BR", ["de"], ["/br/evil.example"]],
      // A reader on a page of a language that nothing says to leave stays.
      ["/br/docs", null, ["de"], ["/de/docs"]],
      ["/br/docs", null, ["pt-BR"], []],
      ["/brazil", "en", ["en"], []],
    ])("on %s with %j stored and %j preferred goes to %j", (path, stored, preferred, expected) => {
      expect(go(path, stored, preferred)).toEqual(expected);
    });
  });

  it("never sends a reader off the site, whatever the address", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^(\/(zh|de)?)?[/\\a-z.]{0,10}$/),
        fc.constantFrom(null, "en", "zh-CN", "de"),
        fc.constantFrom(["zh-CN"], ["de"], ["en"], []),
        (path, stored, preferred) => {
          for (const target of visit(`/${path}`.replace(/^\/\//, "/"), stored, preferred, {
            list: [EN, ZH, DE],
            key: "k",
          })) {
            expect(target.startsWith("//")).toBe(false);
            expect(target.startsWith("/")).toBe(true);
          }
        },
      ),
      { numRuns: 500 },
    );
  });
});
