import type { Message } from "./messages/en";

/**
 * What a first-time reader must be able to rely on in the Dashboard's words, as far as a machine
 * can check it. copy.test.ts applies these to every message. The rest of the copy rules, such as
 * explaining a term where it appears, need a person's judgment, and docs/i18n.md holds them.
 */

/**
 * Words that are no label for an action: a button must name its verb and its object, such as
 * "Create key" or "I have copied the key". Compared in lower case, without end punctuation.
 */
export const VAGUE_LABELS = {
  en: ["ok", "submit", "confirm", "done", "yes", "no", "continue", "next", "got it"],
  "zh-CN": ["确定", "确认", "提交", "完成", "是", "否", "好", "好的", "继续", "下一步"],
} as const;

/**
 * The words that stay the same in Chinese: names of the product, its protocol and its tools. A
 * Chinese text that is identical to the English one must hold only these, or no words at all.
 */
export const SAME_IN_BOTH_LANGUAGES = [
  "Davloom",
  "WebDAV",
  "Cloudflare",
  "Durable",
  "Objects",
  "R2",
];

/** A Chinese term that has one form in the Dashboard: the pattern finds a wrong one. */
export const ONE_TERM_ONLY: readonly { readonly term: string; readonly wrong: RegExp }[] = [
  // "Backend" is 存储后端 everywhere, never a bare 后端.
  { term: "存储后端", wrong: /(?<!存储)后端/ },
  // "Revoke" is 作废. 吊销 reads as a certificate's, and 撤销 means "undo", which is another thing.
  { term: "作废", wrong: /吊销|撤销密钥/ },
];

/** Every text of a message: the string, or each plural form. */
export const formsOf = (message: Message): string[] =>
  typeof message === "string"
    ? [message]
    : [...(message.one === undefined ? [] : [message.one]), message.other];

/** A text as a label is compared: lower case, without the punctuation that ends it. */
export const asLabel = (text: string): string =>
  text
    .trim()
    .replace(/[\s.…!?。！？]+$/u, "")
    .toLowerCase();

/** The words of a text, apart from its placeholders and tags. */
export const wordsOf = (text: string): string[] =>
  text.replace(/\{\w+\}|<\/?\w+>/g, " ").match(/\p{L}[\p{L}\p{N}_-]*/gu) ?? [];
