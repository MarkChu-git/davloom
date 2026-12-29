import { operationMarkdown as write, type Operation } from "@davloom/docs-engine/openapi";
import type { Locale } from "../i18n/locale";
import { translator } from "../i18n/translate";
import { referenceHost } from "./host";

/**
 * One operation of the API as Markdown: English for llms-full.txt, or the language of the page
 * for its button "Copy page as Markdown".
 */
export const operationMarkdown = (operation: Operation, locale: Locale = "en"): string =>
  write(referenceHost(locale), operation, translator(locale));
