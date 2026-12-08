import { Markdown } from "@astryxdesign/core/Markdown";
import { headingsOf } from "@davloom/docs-engine/headings";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LOCALES } from "../i18n/locale";
import { sourceOf } from "./docs";
import { DOC_PAGES } from "./nav";

afterEach(cleanup);

// The search and the links between pages point at the anchors `headingsOf` computes, and the
// browser finds the ones the Markdown renderer wrote. They must be the same, in every language.
describe.each(LOCALES)("the anchors of the pages in %s", (locale) => {
  it.each(DOC_PAGES.map((page) => [page.file, page] as const))("%s", (_, page) => {
    const markdown = sourceOf(page, locale);
    const { container } = render(<Markdown>{markdown}</Markdown>);
    const rendered = [...container.querySelectorAll("h1, h2, h3, h4, h5, h6")].map(
      (heading) => heading.id,
    );
    expect(headingsOf(markdown).map((heading) => heading.id)).toEqual(rendered);
  });
});
