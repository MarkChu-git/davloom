import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import astryxZhCN from "@astryxdesign/core/locales/zh-CN.generated.js";
import { createContext, use, type ReactNode } from "react";
import type { Locale } from "./locale";
import { translator, type Translator } from "./translate";

const LocaleContext = createContext<Locale>("en");

/** Astryx's own words, such as a dialog's Close button, in Chinese; English ships with Astryx. */
const ASTRYX_MESSAGES = { "zh-CN": astryxZhCN };

/** The site's words and Astryx's in `locale`, for everything inside. */
export const LocaleProvider = ({ locale, children }: { locale: Locale; children: ReactNode }) => (
  <LocaleContext value={locale}>
    <InternationalizationProvider locale={locale} messages={ASTRYX_MESSAGES}>
      {children}
    </InternationalizationProvider>
  </LocaleContext>
);

/** The language the page is in; English outside any provider. */
export const useLocale = (): Locale => use(LocaleContext);

/** The words of the language the page is in. */
export const useT = (): Translator => translator(use(LocaleContext));
