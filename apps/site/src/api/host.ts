import type { ReferenceHost } from "@davloom/docs-engine/openapi";
import { LOCALES, type Locale } from "../i18n/locale";
import { apiText } from "../i18n/messages/api";
import { operationGroupTitle, operationText } from "../i18n/messages/content";
import { translator } from "../i18n/translate";
import { SECURE_PREFIX, SESSION_COOKIE, requests } from "./requests";
import { REFERENCE, referencePath } from "./spec";

/** The names of the session cookie, as the messages about it take them. */
export const COOKIE_NAMES = {
  cookie: SESSION_COOKIE,
  secure: `${SECURE_PREFIX}${SESSION_COOKIE}`,
};

const hostOf = (locale: Locale): ReferenceHost => ({
  reference: REFERENCE,
  requests,
  hrefOf: (operation) => referencePath(operation, locale),
  textOf: (operation) => operationText(operation, locale),
  groupTitle: (title) => operationGroupTitle(title, locale),
  describe: (text) => apiText(text, locale),
  accessOf: ({ isPublic }) =>
    isPublic
      ? translator(locale)("ref.public")
      : translator(locale)("ref.session", COOKIE_NAMES).replace(/<\/?code>/g, "`"),
});

const HOSTS = new Map(LOCALES.map((locale) => [locale, hostOf(locale)]));

/** What the engine's reference pages ask the site, in a language: one object for every page. */
export const referenceHost = (locale: Locale): ReferenceHost => HOSTS.get(locale) ?? hostOf(locale);
