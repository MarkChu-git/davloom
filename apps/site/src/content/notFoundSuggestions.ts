import { suggestPages } from "@davloom/docs-engine/site";
import type { Locale } from "../i18n/locale";
import { DOC_PAGES, docPath, pageText } from "./nav";

// The pages of the documentation an address with no page may have meant, in a language. The
// not-found page loads this when it is shown, so the list of pages stays out of the code every page
// loads first.

/** Words every address of the site has, which say nothing about the page that was meant. */
const ADDRESS_WORDS = ["docs", "zh"];

export const suggestionsFor = (pathname: string, locale: Locale) =>
  suggestPages(DOC_PAGES, pathname, {
    ignore: ADDRESS_WORDS,
    labelOf: (page) => pageText(page, locale).label,
  }).map((page) => ({
    label: pageText(page, locale).label,
    href: docPath(page, locale),
    description: pageText(page, locale).description,
  }));
