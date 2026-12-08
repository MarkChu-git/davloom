import { describe, expect, it } from "vitest";
import { SHARE_IMAGE, languageLinks, pageMeta } from "./head";

const SAMPLE = {
  title: "Setup guide | Davloom",
  description: "Deploy it.",
  path: "/docs/quickstart",
};
const property = (meta: readonly Record<string, string | undefined>[], name: string) =>
  meta.filter((entry) => entry["property"] === name).map((entry) => entry["content"]);
const named = (meta: readonly Record<string, string | undefined>[], name: string) =>
  meta.find((entry) => entry["name"] === name)?.["content"];

describe("pageMeta", () => {
  it("gives a search engine the title and the description", () => {
    const meta = pageMeta(SAMPLE, "en");
    expect(meta[0]).toEqual({ title: SAMPLE.title });
    expect(named(meta, "description")).toBe(SAMPLE.description);
  });

  it.each([
    ["en", "https://davloom.hanyang.app/docs/quickstart", "en_US", ["zh_CN"]],
    ["zh-CN", "https://davloom.hanyang.app/zh/docs/quickstart", "zh_CN", ["en_US"]],
  ] as const)("gives a chat or a feed the page in %s", (locale, url, ogLocale, alternates) => {
    const meta = pageMeta(SAMPLE, locale);
    expect(property(meta, "og:title")).toEqual([SAMPLE.title]);
    expect(property(meta, "og:description")).toEqual([SAMPLE.description]);
    expect(property(meta, "og:url")).toEqual([url]);
    expect(property(meta, "og:locale")).toEqual([ogLocale]);
    expect(property(meta, "og:locale:alternate")).toEqual(alternates);
    expect(property(meta, "og:type")).toEqual(["website"]);
    expect(property(meta, "og:site_name")).toEqual(["Davloom"]);
    expect(property(meta, "og:image")).toEqual([SHARE_IMAGE]);
    expect(property(meta, "og:image:width")).toEqual(["1200"]);
    expect(property(meta, "og:image:height")).toEqual(["630"]);
    expect(named(meta, "twitter:card")).toBe("summary_large_image");
    expect(named(meta, "twitter:title")).toBe(SAMPLE.title);
    expect(named(meta, "twitter:description")).toBe(SAMPLE.description);
    expect(named(meta, "twitter:image")).toBe(SHARE_IMAGE);
  });

  it("names an image on the site's own address", () => {
    expect(SHARE_IMAGE).toBe("https://davloom.hanyang.app/og.png");
  });
});

describe("languageLinks", () => {
  it("is the canonical address, one address per language and the English default", () => {
    expect(languageLinks("/docs", "zh-CN").map((link) => [link.rel, link.href])).toEqual([
      ["canonical", "https://davloom.hanyang.app/zh/docs"],
      ["alternate", "https://davloom.hanyang.app/docs"],
      ["alternate", "https://davloom.hanyang.app/zh/docs"],
      ["alternate", "https://davloom.hanyang.app/docs"],
    ]);
  });
});
