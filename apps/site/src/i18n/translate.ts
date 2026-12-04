import { en } from "./messages/en";
import { zhCN } from "./messages/zh-CN";
import type { Locale } from "./locale";

export type MessageKey = keyof typeof en;
export type Messages = Readonly<Record<MessageKey, string>>;

const CATALOGS: Readonly<Record<Locale, Messages>> = { en, "zh-CN": zhCN };

export interface Translator {
  readonly locale: Locale;
  /** A message, with each `{name}` in it replaced by the value of that name. */
  (key: MessageKey, values?: Readonly<Record<string, string | number>>): string;
}

/** The words of a language. */
export const translator = (locale: Locale): Translator => {
  const catalog = CATALOGS[locale];
  const t = (key: MessageKey, values?: Readonly<Record<string, string | number>>): string => {
    const message = catalog[key];
    if (values === undefined) return message;
    return message.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
  };
  return Object.assign(t, { locale });
};
