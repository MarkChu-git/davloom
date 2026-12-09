import { describe, expect, it } from "vitest";
import { defineDocsSite } from "./config";
import { tinyHead, tinySite } from "./fixture";
import { createHead } from "./head";

const SAMPLE = {
  title: "Install | Tinydocs",
  description: "Deploy it.",
  path: "/docs/install",
};
const property = (meta: readonly Record<string, string | undefined>[], name: string) =>
  meta.filter((entry) => entry["property"] === name).map((entry) => entry["content"]);
const named = (meta: readonly Record<string, string | undefined>[], name: string) =>
  meta.find((entry) => entry["name"] === name)?.["content"];

const { languageLinks, pageMeta, shareImage } = tinyHead;

describe("pageMeta", () => {
  it("gives a search engine the title and the description", () => {
    const meta = pageMeta(SAMPLE, "en");
    expect(meta[0]).toEqual({ title: SAMPLE.title });
    expect(named(meta, "description")).toBe(SAMPLE.description);
  });

  it.each([
    ["en", "https://tiny.example/docs/install", "en_US", ["pt_BR"]],
    ["pt-BR", "https://tiny.example/pt/docs/install", "pt_BR", ["en_US"]],
  ] as const)("gives a chat or a feed the page in %s", (locale, url, ogLocale, alternates) => {
    const meta = pageMeta(SAMPLE, locale);
    expect(property(meta, "og:title")).toEqual([SAMPLE.title]);
    expect(property(meta, "og:description")).toEqual([SAMPLE.description]);
    expect(property(meta, "og:url")).toEqual([url]);
    expect(property(meta, "og:locale")).toEqual([ogLocale]);
    expect(property(meta, "og:locale:alternate")).toEqual(alternates);
    expect(property(meta, "og:type")).toEqual(["website"]);
    expect(property(meta, "og:site_name")).toEqual(["Tinydocs"]);
    expect(property(meta, "og:image")).toEqual([shareImage]);
    expect(property(meta, "og:image:width")).toEqual(["800"]);
    expect(property(meta, "og:image:height")).toEqual(["400"]);
    expect(named(meta, "twitter:card")).toBe("summary_large_image");
    expect(named(meta, "twitter:title")).toBe(SAMPLE.title);
    expect(named(meta, "twitter:description")).toBe(SAMPLE.description);
    expect(named(meta, "twitter:image")).toBe(shareImage);
  });

  it("names an image on the site's own address", () => {
    expect(shareImage).toBe("https://tiny.example/card.png");
  });

  it("leaves out the image tags of a site that has no picture, and asks for a plain card", () => {
    const { shareImage: _image, ...withoutImage } = tinySite;
    const bare = createHead(defineDocsSite(withoutImage));
    const meta = bare.pageMeta(SAMPLE, "en");
    expect(bare.shareImage).toBeUndefined();
    expect(property(meta, "og:image")).toEqual([]);
    expect(property(meta, "og:image:width")).toEqual([]);
    expect(named(meta, "twitter:image")).toBeUndefined();
    expect(named(meta, "twitter:card")).toBe("summary");
  });
});

describe("languageLinks", () => {
  it("is the canonical address, one address per language and the default one", () => {
    expect(languageLinks("/docs", "pt-BR").map((link) => [link.rel, link.href])).toEqual([
      ["canonical", "https://tiny.example/pt/docs"],
      ["alternate", "https://tiny.example/docs"],
      ["alternate", "https://tiny.example/pt/docs"],
      ["alternate", "https://tiny.example/docs"],
    ]);
    expect(languageLinks("/", "pt-BR").map((link) => link.hrefLang)).toEqual([
      undefined,
      "en",
      "pt-BR",
      "x-default",
    ]);
  });
});

describe("createHead given only what names the site", () => {
  it("needs no pages, and makes the head the whole description makes", () => {
    const { name, origin, languages, shareImage: card } = tinySite;
    const alone = createHead({ name, origin, languages, shareImage: card });
    expect(alone.shareImage).toBe(tinyHead.shareImage);
    expect(alone.languageLinks("/docs", "pt-BR")).toEqual(tinyHead.languageLinks("/docs", "pt-BR"));
    expect(alone.pageMeta(SAMPLE, "pt-BR")).toEqual(tinyHead.pageMeta(SAMPLE, "pt-BR"));
  });
});
