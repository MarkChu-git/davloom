import { typeScriptOf as write, type Schema } from "@davloom/docs-engine/openapi";
import type { Locale } from "../i18n/locale";
import { apiText } from "../i18n/messages/api";
import { REFERENCE } from "./spec";

/** The TypeScript of a body or an answer, its doc comments in the page's language. */
export const typeScriptOf = (schema: Schema, name: string, locale: Locale = "en"): string =>
  write(REFERENCE.reader, schema, name, { describe: (text) => apiText(text, locale) });
