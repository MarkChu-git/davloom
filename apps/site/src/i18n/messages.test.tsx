import { cleanup, render, screen } from "@testing-library/react";
import { titlesOf } from "@davloom/docs-engine/site";
import { afterEach, describe, expect, it } from "vitest";
import { OPERATIONS, OPERATION_GROUPS } from "../api/spec";
import { DOC_GROUPS, DOC_PAGES, groupTitle, pageText } from "../content/nav";
import { LocaleProvider, useT } from "./context";
import {
  ZH_GROUPS,
  ZH_OPERATIONS,
  ZH_OPERATION_GROUPS,
  ZH_PAGES,
  operationGroupTitle,
  operationDescription,
  operationText,
} from "./messages/content";
import { en } from "./messages/en";
import { zhCN } from "./messages/zh-CN";
import { RichText } from "./RichText";
import { translator, type MessageKey } from "./translate";

afterEach(cleanup);

const KEYS = Object.keys(en).filter((key): key is MessageKey => key in en);
/** The messages that are a name, and so the same in both languages. */
const PROPER_NOUNS: readonly MessageKey[] = ["brand.name", "doc.suffix", "landing.run.docker"];
const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .toSorted((a, b) => String(a).localeCompare(String(b)));
const tags = (text: string) => [...text.matchAll(/<(\/?\w+)>/g)].map((match) => match[1]);

const Probe = () => {
  const t = useT();
  return (
    <p>
      {t.locale}:{t("search.trigger")}
    </p>
  );
};

const render2 = (text: string, renderers: Record<string, (words: string) => string>) =>
  render(
    <p data-testid="out">
      <RichText text={text} tags={renderers} />
    </p>,
  ).container;

describe("the messages", () => {
  it("have the same keys in both languages", () => {
    expect(Object.keys(zhCN).toSorted((a, b) => a.localeCompare(b))).toEqual(
      Object.keys(en).toSorted((a, b) => a.localeCompare(b)),
    );
  });

  it.each(KEYS)("%s is written in both, with the same placeholders and tags", (key) => {
    const english = en[key];
    const chinese = zhCN[key];
    expect(english.trim()).not.toBe("");
    expect(chinese.trim()).not.toBe("");
    expect(placeholders(chinese)).toEqual(placeholders(english));
    expect(tags(chinese)).toEqual(tags(english));
  });

  it("are Chinese where they are words, not just copies of the English", () => {
    const same = KEYS.filter((key) => en[key] === zhCN[key]);
    // Names, such as Davloom and Docker, are the same in both.
    expect(same.toSorted()).toEqual(PROPER_NOUNS.toSorted());
    for (const key of KEYS.filter((candidate) => !same.includes(candidate))) {
      expect(zhCN[key]).toMatch(/[一-鿿：]/);
    }
  });

  it("use full-width punctuation next to Chinese, as docs/i18n.md asks", () => {
    for (const key of KEYS) {
      expect(zhCN[key], key).not.toMatch(/[一-鿿][,;?!]/);
    }
  });
});

describe("the translator", () => {
  it("answers in the language it was made for", () => {
    expect(translator("en")("nav.docs")).toBe("Documentation");
    expect(translator("zh-CN")("nav.docs")).toBe("文档");
    expect(translator("zh-CN").locale).toBe("zh-CN");
  });

  it("fills in placeholders, and leaves one it has no value for", () => {
    expect(translator("en")("pager.link", { direction: "Next", label: "Docker" })).toBe(
      "Next: Docker",
    );
    expect(translator("zh-CN")("pager.link", { direction: "下一页", label: "Docker" })).toBe(
      "下一页：Docker",
    );
    expect(translator("en")("ref.response", { status: 200 })).toBe("Example response (200)");
    expect(translator("en")("pager.link", { direction: "Next" })).toBe("Next: {label}");
  });
});

describe("the provider", () => {
  it.each([
    ["en", "en:Search docs"],
    ["zh-CN", "zh-CN:搜索文档"],
  ] as const)("gives a component the words of %s", (locale, text) => {
    render(
      <LocaleProvider locale={locale}>
        <Probe />
      </LocaleProvider>,
    );
    expect(screen.getByText(text)).toBeDefined();
  });

  it("is English outside any provider", () => {
    render(<Probe />);
    expect(screen.getByText("en:Search docs")).toBeDefined();
  });
});

describe("RichText", () => {
  it("hands each tag's words to its renderer, and keeps the text around them", () => {
    render(
      <p data-testid="out">
        <RichText
          text="See <link>the guide</link> or <code>/api</code>."
          tags={{
            link: (words) => <a href="/x">{words}</a>,
            code: (words) => <code>{words}</code>,
          }}
        />
      </p>,
    );
    expect(screen.getByRole("link", { name: "the guide" }).getAttribute("href")).toBe("/x");
    expect(screen.getByText("/api").tagName).toBe("CODE");
    expect(screen.getByTestId("out").textContent).toBe("See the guide or /api.");
  });

  it("keeps the words of a tag that has no renderer, and a text without tags", () => {
    expect(render2("a <b>bold</b> word", {}).textContent).toBe("a bold word");
    cleanup();
    expect(render2("plain", {}).textContent).toBe("plain");
  });

  it("lets a translation move the link within its sentence", () => {
    render(
      <p data-testid="out">
        <RichText
          text={zhCN["ref.sessionMore"]}
          tags={{ link: (words) => <a href="#a">{words}</a> }}
        />
      </p>,
    );
    expect(screen.getByRole("link").textContent).toBe("身份验证");
  });
});

describe("what the navigation says in Chinese", () => {
  it("has every page of the documentation, and no other", () => {
    expect(Object.keys(ZH_PAGES).toSorted()).toEqual(DOC_PAGES.map((page) => page.file).toSorted());
  });

  it("has every group, folder, separator and link of the sidebar, and no other", () => {
    expect(Object.keys(ZH_GROUPS).toSorted()).toEqual(titlesOf(DOC_GROUPS).toSorted());
    expect(Object.keys(ZH_OPERATION_GROUPS).toSorted()).toEqual(
      OPERATION_GROUPS.map((group) => group.title).toSorted(),
    );
  });

  it("has every operation, and no other", () => {
    expect(Object.keys(ZH_OPERATIONS).toSorted()).toEqual(
      OPERATIONS.map((operation) => operation.id).toSorted(),
    );
  });

  it.each(DOC_PAGES.map((page) => [page.file, page] as const))(
    "describes %s in a sentence",
    (_, page) => {
      const text = pageText(page, "zh-CN");
      expect(text.label).toMatch(/[一-鿿]|Docker/);
      expect(text.description.endsWith("。")).toBe(true);
      expect(pageText(page, "en")).toBe(page);
    },
  );

  it.each(OPERATIONS.map((operation) => [operation.id, operation] as const))(
    "names %s",
    (_, operation) => {
      const text = operationText(operation, "zh-CN");
      expect(text.title).toMatch(/[一-鿿]|OpenAPI/);
      expect(text.summary.length).toBeGreaterThan(1);
      expect(operationText(operation, "en")).toBe(operation);
    },
  );

  it.each(OPERATIONS.map((operation) => [operation.id, operation] as const))(
    "describes %s to a search engine in the punctuation of the language",
    (_, operation) => {
      const english = operationDescription(operation, "en");
      expect(english).toBe(`${operation.method} ${operation.path}: ${operation.summary}.`);
      const chinese = operationDescription(operation, "zh-CN");
      expect(chinese.startsWith(`${operation.method} ${operation.path}：`)).toBe(true);
      expect(chinese.endsWith("。")).toBe(true);
      expect(chinese).not.toMatch(/[一-鿿][.:]/);
    },
  );

  it("falls back to the English for what it has no words for", () => {
    const page = { file: "docs/none.md", label: "None", description: "Nothing." };
    expect(pageText(page, "zh-CN")).toBe(page);
    expect(groupTitle("Unknown", "zh-CN")).toBe("Unknown");
    expect(operationGroupTitle("Unknown", "zh-CN")).toBe("Unknown");
    expect(operationText({ id: "none", title: "None", summary: "Nothing" }, "zh-CN").title).toBe(
      "None",
    );
    expect(groupTitle("How it works", "en")).toBe("How it works");
    expect(groupTitle("How it works", "zh-CN")).toBe("工作原理");
    expect(operationGroupTitle("Storage", "zh-CN")).toBe("存储");
    expect(operationGroupTitle("Storage", "en")).toBe("Storage");
  });
});

/**
 * Labels that leave a first-time visitor guessing what a control is or does. A label is compared in
 * full, ignoring case and a trailing ellipsis, so "Docs" is refused and "Docs on GitHub" is not.
 */
const VAGUE_LABELS = [
  "docs",
  "api",
  "quickstart",
  "open in",
  "copy markdown",
  "on this page",
  "here",
  "click here",
  "more",
  "read more",
  "learn more",
  "details",
  "link",
  "toggle",
  "快速开始",
  "更多",
  "这里",
  "点击这里",
  "了解更多",
  "详情",
  "链接",
  "在此打开",
  "在以下应用中打开",
  "本页目录",
];

/** The labels of buttons, links and icon-only controls: each says what happens or what it opens. */
const ACTIONS: readonly MessageKey[] = [
  "nav.open",
  "nav.close",
  "theme.toggle",
  "language.label",
  "github.label",
  "search.trigger",
  "doc.edit",
  "doc.feedback",
  "doc.copyMarkdown",
  "doc.viewMarkdown",
  "doc.openIn",
  "doc.askAi",
  "doc.openClaude",
  "doc.openChatGPT",
  "code.copy",
  "landing.getStarted",
  "landing.deploy",
  "landing.run.guide",
  "landing.run.dockerGuide",
  "landing.connect.button",
  "landing.footer.source",
  "notFound.home",
];

const normal = (label: string) =>
  label
    .trim()
    .replace(/[….]+$/u, "")
    .trim()
    .toLowerCase();
const words = (label: string) => label.trim().split(/\s+/u).length;

describe("the copy a first-time visitor reads", () => {
  it.each(KEYS)("%s is not a vague label, in either language", (key) => {
    expect(VAGUE_LABELS).not.toContain(normal(en[key]));
    expect(VAGUE_LABELS).not.toContain(normal(zhCN[key]));
  });

  it.each(ACTIONS)("%s names what it does or opens, in two words or more", (key) => {
    expect(words(en[key]), en[key]).toBeGreaterThanOrEqual(2);
    expect(en[key]).not.toBe(zhCN[key]);
  });

  it("has no page, group or operation labelled with a vague word, in either language", () => {
    const labels = [
      ...DOC_PAGES.flatMap((page) => [page.label, pageText(page, "zh-CN").label]),
      ...titlesOf(DOC_GROUPS).flatMap((title) => [title, groupTitle(title, "zh-CN")]),
      ...OPERATIONS.flatMap((operation) => [
        operation.title,
        operationText(operation, "zh-CN").title,
      ]),
      ...OPERATION_GROUPS.map((group) => group.title),
    ];
    for (const label of labels) expect(VAGUE_LABELS, label).not.toContain(normal(label));
  });

  it("says in Chinese what it says in English, for every group, page and operation", () => {
    const names = new Set(["Docker"]);
    for (const page of DOC_PAGES) {
      const zh = pageText(page, "zh-CN");
      if (!names.has(page.label)) expect(zh.label, page.file).not.toBe(page.label);
      expect(zh.description, page.file).not.toBe(page.description);
    }
    for (const group of DOC_GROUPS) {
      expect(groupTitle(group.title, "zh-CN")).not.toBe(group.title);
    }
    for (const operation of OPERATIONS) {
      expect(operationText(operation, "zh-CN").title).not.toBe(operation.title);
      expect(operationText(operation, "zh-CN").summary).not.toBe(operation.summary);
    }
  });

  it("tells the visitor what to do when a search finds nothing", () => {
    expect(en["search.empty"]).toMatch(/try/i);
    expect(zhCN["search.empty"]).toMatch(/请|试/u);
    expect(en["search.placeholder"]).toMatch(/type/i);
    expect(zhCN["search.placeholder"]).toMatch(/输入/u);
  });
});
