import { describe, expect, it } from "vitest";
import openapi from "../../api/openapi.json";
import { apiText, ZH_API_TEXT } from "./api";

/** Every `description` in the OpenAPI document, the ones of answers and of fields alike. */
const descriptions = (node: unknown, found = new Set<string>()): Set<string> => {
  if (Array.isArray(node)) node.forEach((item) => descriptions(item, found));
  else if (typeof node === "object" && node !== null) {
    for (const [key, value] of Object.entries(node)) {
      if (key === "description" && typeof value === "string") found.add(value);
      else descriptions(value, found);
    }
  }
  return found;
};

describe("the sentences of the API reference in Chinese", () => {
  const english = [...descriptions(openapi)].toSorted();

  it("has an entry for every sentence of the document, and none for a sentence it lost", () => {
    expect(Object.keys(ZH_API_TEXT).toSorted()).toEqual(english);
  });

  it.each(english)("translates %j into Chinese", (text) => {
    const chinese = apiText(text, "zh-CN");
    expect(chinese).not.toBe(text);
    expect(chinese).toMatch(/\p{Script=Han}/u);
    // What is code in English stays code: a name in backticks is in backticks in Chinese too.
    expect(chinese.match(/`[^`]+`/g)).toEqual(text.match(/`[^`]+`/g));
  });

  it("leaves English as it is, and a sentence it has no entry for", () => {
    expect(apiText("Whether the server answers", "en")).toBe("Whether the server answers");
    expect(apiText("A sentence nobody wrote", "zh-CN")).toBe("A sentence nobody wrote");
  });
});
