import { describe, expect, it } from "vitest";
import {
  asLabel,
  formsOf,
  ONE_TERM_ONLY,
  SAME_IN_BOTH_LANGUAGES,
  VAGUE_LABELS,
  wordsOf,
} from "./copyRules";
import { en, type MessageKey } from "./messages/en";
import { MESSAGES } from "./translate";

// The two things about the Dashboard's words that a machine can check, for every message: that
// Chinese says something other than English does, and that no button is labeled with a vague word.

const KEYS = Object.keys(en).filter((key): key is MessageKey => key in en);

describe("every message has Chinese words of its own", () => {
  it("has every key in both languages", () => {
    expect(Object.keys(MESSAGES["zh-CN"]).toSorted()).toEqual(KEYS.toSorted());
  });

  it("writes Chinese that differs from the English, unless it is only names or symbols", () => {
    const copied = KEYS.filter((key) => {
      const english = formsOf(en[key]);
      return formsOf(MESSAGES["zh-CN"][key]).some(
        (chinese) =>
          english.includes(chinese) &&
          wordsOf(chinese).some((word) => !SAME_IN_BOTH_LANGUAGES.includes(word)),
      );
    });
    expect(copied, "keys whose Chinese is the English text").toEqual([]);
  });
});

describe("labels name their action", () => {
  it.each(["en", "zh-CN"] as const)("has no %s message that is only a vague word", (locale) => {
    const vague = new Set<string>(VAGUE_LABELS[locale]);
    const found = KEYS.filter((key) =>
      formsOf(MESSAGES[locale][key]).some((text) => vague.has(asLabel(text))),
    );
    expect(found, `${locale} messages that are only a vague word`).toEqual([]);
  });

  it("catches the vague words it lists", () => {
    for (const word of ["OK", "Submit.", " Confirm ", "Done", "Yes", "No", "Continue…"]) {
      expect(VAGUE_LABELS.en).toContain(asLabel(word));
    }
    for (const word of ["确定", "完成。", "是", "否"]) {
      expect(VAGUE_LABELS["zh-CN"]).toContain(asLabel(word));
    }
    expect(VAGUE_LABELS.en).not.toContain(asLabel("Create key"));
  });
});

describe("Chinese uses one term for one thing", () => {
  it.each(ONE_TERM_ONLY)("writes $term, and never the other forms", ({ wrong }) => {
    const found = KEYS.filter((key) =>
      formsOf(MESSAGES["zh-CN"][key]).some((text) => wrong.test(text)),
    );
    expect(found).toEqual([]);
  });
});
