import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import astryxZhCN from "@astryxdesign/core/locales/zh-CN.generated.js";
import { DocsEngineProvider, ENGINE_MESSAGE_KEYS } from "@davloom/docs-engine/i18n";
import { createContext, use, type ReactNode } from "react";
import { LOCALES, type Locale } from "./locale";
import { translator, type Translator } from "./translate";

const LocaleContext = createContext<Locale>("en");

/** Astryx's own words, such as a dialog's Close button, in Chinese; English ships with Astryx. */
const ASTRYX_MESSAGES = { "zh-CN": astryxZhCN };

/**
 * The words of the engine's blocks as the site's catalogs have them: the engine's own, and the
 * site's where it words one itself (`diagram.failed`). They are handed to the engine, so the
 * catalogs here stay the one place the site's texts are written and checked.
 */
const ENGINE_WORDS = new Map(
  LOCALES.map((locale) => {
    const t = translator(locale);
    return [locale, Object.fromEntries(ENGINE_MESSAGE_KEYS.map((key) => [key, t(key)]))] as const;
  }),
);

/** The site's words, the engine's and Astryx's in `locale`, for everything inside. */
export const LocaleProvider = ({ locale, children }: { locale: Locale; children: ReactNode }) => (
  <LocaleContext value={locale}>
    <InternationalizationProvider locale={locale} messages={ASTRYX_MESSAGES}>
      <DocsEngineProvider locale={locale} messages={ENGINE_WORDS.get(locale)}>
        {children}
      </DocsEngineProvider>
    </InternationalizationProvider>
  </LocaleContext>
);

/** The words of the language the page is in. */
export const useT = (): Translator => translator(use(LocaleContext));
