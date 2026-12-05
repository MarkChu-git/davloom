import { LANGUAGE_STORAGE_KEY, type Locale } from "./locale";

/** Keeps the language a reader chose in this browser, where the first-paint script reads it. */
export const rememberLanguage = (locale: Locale): void => {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, locale);
  } catch {
    // Without storage, as in a private window, the choice lasts as long as the page's address.
  }
};
