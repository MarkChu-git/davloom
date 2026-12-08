import { createContext, use, useMemo, type ReactNode } from "react";
import { ENGINE_CATALOGS, en, type EngineMessageKey, type EngineMessages } from "./messages";

/** The words of one language, as the engine's blocks ask for them. */
export interface EngineTranslator {
  /** The language the blocks are in: the one the host gave `DocsEngineProvider`. */
  readonly locale: string;
  /** A message, with each `{name}` in it replaced by the value of that name. */
  (key: EngineMessageKey, values?: Readonly<Record<string, string | number>>): string;
}

interface EngineSetup {
  readonly locale: string;
  readonly messages: Readonly<Partial<Record<EngineMessageKey, string>>>;
}

const NO_OVERRIDES = {} as const;

const SetupContext = createContext<EngineSetup>({ locale: "en", messages: NO_OVERRIDES });

/**
 * Tells the engine's blocks which language they are in, and lets the host word any of their
 * messages itself. A message is the host's own when it gives one, else the engine's in `locale`
 * (the engine has `en` and `zh-CN`), else the engine's English. Without a provider the blocks
 * speak English.
 */
export const DocsEngineProvider = ({
  locale,
  messages = NO_OVERRIDES,
  children,
}: {
  /** A BCP 47 tag, such as `en` or `zh-CN`. A language the engine has no words for gets English. */
  locale: string;
  /** The messages the host words itself, for `locale`. */
  messages?: Readonly<Partial<Record<EngineMessageKey, string>>>;
  children: ReactNode;
}) => {
  const setup = useMemo(() => ({ locale, messages }), [locale, messages]);
  return <SetupContext value={setup}>{children}</SetupContext>;
};

/** The translator for `locale`, with the host's `messages` above the engine's own. */
export const engineTranslator = (
  locale: string,
  messages: Readonly<Partial<Record<EngineMessageKey, string>>> = NO_OVERRIDES,
): EngineTranslator => {
  const catalog: EngineMessages = Object.hasOwn(ENGINE_CATALOGS, locale)
    ? (ENGINE_CATALOGS[locale] ?? en)
    : en;
  const t = (key: EngineMessageKey, values?: Readonly<Record<string, string | number>>): string => {
    const message = messages[key] ?? catalog[key];
    if (values === undefined) return message;
    return message.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));
  };
  return Object.assign(t, { locale });
};

/** The words of the language the engine's blocks are in. */
export const useEngineT = (): EngineTranslator => {
  const { locale, messages } = use(SetupContext);
  return useMemo(() => engineTranslator(locale, messages), [locale, messages]);
};
