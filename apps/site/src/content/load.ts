import { loadMathFor } from "@davloom/docs-engine/math";
import type { Locale } from "../i18n/locale";
import { sourceOf } from "./docs";
import { contentFile, type DocPage } from "./nav";

/**
 * What a route awaits before it renders a page of the documentation: KaTeX for a page with a
 * formula, and an MDX page's script. On the server, so the prerendered page is whole, and on a visit
 * that starts in the browser. A page is MDX when its file is, in every language.
 */
export const loadDocPage = async (page: DocPage, locale: Locale): Promise<void> => {
  await Promise.all([
    loadMathFor(sourceOf(page, locale)),
    page.file.endsWith(".mdx")
      ? import("./pages").then(({ mdxPages }) => mdxPages.load(contentFile(page.file, locale)))
      : undefined,
  ]);
};
