import { DocMarkdown } from "@davloom/docs-engine";
import { headingsOf } from "@davloom/docs-engine/headings";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LOCALES } from "../i18n/locale";
import { loadAllSources, sourceOf } from "./docs";
import { DOC_PAGES } from "./nav";

// The pages' text loads when a page shows it; these read every page's.
await loadAllSources();

afterEach(cleanup);

// The search and the links between pages point at the anchors `headingsOf` computes, and the
// browser finds the ones the page's renderer wrote. They must be the same, in every language. A
// heading an example draws has no anchor, and one marked `[toc]` is drawn by no Markdown.
describe.each(LOCALES)("the anchors of the pages in %s", (locale) => {
  it.each(DOC_PAGES.map((page) => [page.file, page] as const))("%s", (_, page) => {
    const markdown = sourceOf(page, locale);
    const { container } = render(<DocMarkdown source={markdown} />);
    const rendered = [
      ...container.querySelectorAll("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]"),
    ].map((heading) => heading.id);
    const listed = headingsOf(markdown).filter((heading) => heading.toc !== "only");
    expect(listed.map((heading) => heading.id)).toEqual(rendered);
  });
});
