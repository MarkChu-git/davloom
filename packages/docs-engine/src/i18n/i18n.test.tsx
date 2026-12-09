import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DocsEngineProvider, engineTranslator, useEngineT } from "./context";
import { ENGINE_CATALOGS, ENGINE_MESSAGE_KEYS, en, zhCN, type EngineMessageKey } from "./messages";

afterEach(cleanup);

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .toSorted((a, b) => String(a).localeCompare(String(b)));

/** Shows what the engine's blocks would say for `key`, and the language they think they are in. */
const Probe = ({ word }: { word: EngineMessageKey }) => {
  const t = useEngineT();
  return (
    <p>
      {t.locale}:{t(word)}
    </p>
  );
};

describe("the engine's messages", () => {
  it("have the same keys in both languages", () => {
    expect(Object.keys(zhCN).toSorted()).toEqual(Object.keys(en).toSorted());
    expect(ENGINE_MESSAGE_KEYS.toSorted()).toEqual(Object.keys(en).toSorted());
  });

  it.each(ENGINE_MESSAGE_KEYS)("%s is written in both, with the same placeholders", (key) => {
    expect(en[key].trim()).not.toBe("");
    expect(zhCN[key].trim()).not.toBe("");
    expect(placeholders(zhCN[key])).toEqual(placeholders(en[key]));
  });

  it.each(ENGINE_MESSAGE_KEYS)("%s is Chinese in Chinese, with full-width punctuation", (key) => {
    expect(zhCN[key]).not.toBe(en[key]);
    // A message that is only its placeholders joined by a full-width colon (`pager.link`) has no
    // Chinese character of its own; the colon is what makes it Chinese, as in the site's own check.
    expect(zhCN[key]).toMatch(/[一-鿿：]/u);
    expect(zhCN[key]).not.toMatch(/[一-鿿][,;:?!]/u);
  });

  it("are not vague labels, in either language", () => {
    const vague = ["ok", "submit", "confirm", "done", "确定", "提交", "确认", "完成"];
    for (const key of ENGINE_MESSAGE_KEYS) {
      for (const text of [en[key], zhCN[key]]) expect(vague).not.toContain(text.toLowerCase());
    }
  });

  it("are the catalogs of the two languages the engine has", () => {
    expect(Object.keys(ENGINE_CATALOGS).toSorted()).toEqual(["en", "zh-CN"]);
  });
});

describe("the provider", () => {
  it.each([
    ["en", "en:Note"],
    ["zh-CN", "zh-CN:注意"],
  ] as const)("gives the blocks the words of %s", (locale, text) => {
    render(
      <DocsEngineProvider locale={locale}>
        <Probe word="callout.note" />
      </DocsEngineProvider>,
    );
    expect(screen.getByText(text)).toBeDefined();
  });

  it("is English outside any provider", () => {
    render(<Probe word="callout.note" />);
    expect(screen.getByText("en:Note")).toBeDefined();
  });

  it("answers in English for a language the engine has no words for, and says which it was given", () => {
    render(
      <DocsEngineProvider locale="fr">
        <Probe word="code.copy" />
      </DocsEngineProvider>,
    );
    expect(screen.getByText("fr:Copy code")).toBeDefined();
  });

  it("puts the host's own words above the engine's, and keeps the engine's for the rest", () => {
    render(
      <DocsEngineProvider locale="zh-CN" messages={{ "code.copy": "复制这段代码" }}>
        <Probe word="code.copy" />
        <Probe word="code.copied" />
      </DocsEngineProvider>,
    );
    expect(screen.getByText("zh-CN:复制这段代码")).toBeDefined();
    expect(screen.getByText("zh-CN:已复制到剪贴板")).toBeDefined();
  });

  it("lets a host that has the language the engine lacks supply every message", () => {
    const french = Object.fromEntries(ENGINE_MESSAGE_KEYS.map((key) => [key, `fr ${key}`]));
    render(
      <DocsEngineProvider locale="fr" messages={french}>
        <Probe word="callout.tip" />
      </DocsEngineProvider>,
    );
    expect(screen.getByText("fr:fr callout.tip")).toBeDefined();
  });
});

describe("the translator", () => {
  it("answers in the language it was made for", () => {
    expect(engineTranslator("en")("diagram.name")).toBe("Diagram");
    expect(engineTranslator("zh-CN")("diagram.name")).toBe("图表");
    expect(engineTranslator("zh-CN").locale).toBe("zh-CN");
  });

  it("falls back to the English for a language it has no catalog for", () => {
    expect(engineTranslator("de")("diagram.name")).toBe("Diagram");
  });

  it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
    "treats the language tag %j, a name every object has, as unknown",
    (tag) => {
      expect(engineTranslator(tag)("diagram.name")).toBe("Diagram");
    },
  );

  it("falls back to the engine's words for a key the host did not word", () => {
    const t = engineTranslator("en", { "diagram.name": "Chart" });
    expect(t("diagram.name")).toBe("Chart");
    expect(t("callout.tip")).toBe("Tip");
  });

  it("fills in the placeholders of a host's words, and leaves one it has no value for", () => {
    const t = engineTranslator("en", { "code.copy": "Copy {name} and {other}" });
    expect(t("code.copy", { name: "this", other: 2 })).toBe("Copy this and 2");
    expect(t("code.copy", { name: "this" })).toBe("Copy this and {other}");
  });
});
