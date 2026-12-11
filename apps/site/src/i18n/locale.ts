import { createLocales } from "@davloom/docs-engine/site";
import { languages, type Locale } from "../identity";

// The site's languages and the addresses they have, from the list in site.ts: the engine computes
// them, so this file only gives them the names the pages import.
export type { Locale };

const locales = createLocales(languages);

export const LOCALES: readonly Locale[] = locales.LOCALES;

export const DEFAULT_LOCALE: Locale = locales.DEFAULT_LOCALE;

/** What a language calls itself, so a reader finds theirs whichever language the page shows. */
export const LANGUAGE_NAMES: Readonly<Record<Locale, string>> = locales.LANGUAGE_NAMES;

/** Where the choice of language is kept, in this browser. */
export const LANGUAGE_STORAGE_KEY = locales.LANGUAGE_STORAGE_KEY;

/** The language an address is in: its first segment is `zh` for Chinese, English otherwise. */
export const localeOfPath = locales.localeOfPath;

/** The language a route's `locale` parameter names; `undefined` for a segment no language has. */
export const localeOfSegment = locales.localeOfSegment;

/** The direction a language is written in, for `<html dir>`: left to right for both of the site's. */
export const dirOf = locales.dirOf;

/** An address without its language segment: `/zh/docs` is `/docs`, and `/zh` is `/`. */
export const withoutLocale = locales.withoutLocale;

/** The address of a path, in a language: `/docs` for English, `/zh/docs` for Chinese. */
export const withLocale = locales.withLocale;

/** Keeps the language a reader chose in this browser, where the first-paint script reads it. */
export const rememberLanguage = locales.rememberLanguage;

/** The inline script of every page: takes a reader to the language they chose. */
export const LANGUAGE_SCRIPT = locales.LANGUAGE_SCRIPT;
