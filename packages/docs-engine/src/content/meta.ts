import { linkDestinations } from "../graph/graph";
import { headingsOf } from "../markdown/headings";

// What every page of a site needs to know of a file's Markdown without the text itself. A module of
// its own, with no React in it, so the build's MDX plugin computes it as a page does.

/**
 * What every page needs to know of a file without its text: its title, the anchors of its headings
 * in order, and its links. The `?docmeta` query of the `docsMdx` plugin gives it for a file at build
 * time, from the same text the `?markdown` query gives (`docsPageMeta`).
 */
export interface DocsPageMeta {
  /** The text of its first level 1 heading, as `headingsOf` reads it; none without one. */
  readonly title?: string;
  /** Each heading's anchor, in order, with the anchor it had before anchors kept every script. */
  readonly anchors: readonly (readonly [id: string, legacyId?: string])[];
  /** Its links, as `linkDestinations` reads them. */
  readonly links: readonly string[];
}

/** What every page needs to know of a file's Markdown without the text itself. */
export const docsPageMeta = (markdown: string): DocsPageMeta => {
  const headings = headingsOf(markdown);
  const title = headings.find((heading) => heading.level === 1)?.text;
  return {
    ...(title === undefined ? {} : { title }),
    anchors: headings.map((heading) =>
      heading.legacyId === undefined ? [heading.id] : [heading.id, heading.legacyId],
    ),
    links: linkDestinations(markdown),
  };
};
