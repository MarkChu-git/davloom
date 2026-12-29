import type { Locale } from "./site";

const en = {
  documentation: "Documentation",
  trail: "Where this page is",
  edit: "Edit this page",
  home: "A documentation site from Markdown files and an OpenAPI document.",
  read: "Read the documentation",
  missing: "This page does not exist.",
};

/** The site's own words in each language. The engine has the words of everything it draws. */
export const WORDS: Readonly<Record<Locale, typeof en>> = { en };
