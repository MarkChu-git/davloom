import { createFileRoute } from "@tanstack/react-router";
import { DocView } from "../../../components/DocView";
import { sourceOf, titleOf } from "../../../content/docs";
import { basePath, pageBySlug } from "../../../content/nav";
import { languageLinks, pageMeta } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";
import { pageText } from "../../../i18n/messages/content";
import { loadMathFor } from "../../../markdown/math";
import { mathLinks } from "../../../markdown/mathLinks";

const first = pageBySlug("");

export const Route = createFileRoute("/{-$locale}/docs/")({
  loader: async ({ params }) => {
    if (first !== undefined) {
      await loadMathFor(sourceOf(first, localeOfSegment(params.locale) ?? DEFAULT_LOCALE));
    }
  },
  head: ({ params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    return first === undefined
      ? {}
      : {
          meta: pageMeta(
            {
              title: `${titleOf(first, locale)} | Davloom`,
              description: pageText(first, locale).description,
              path: basePath(first),
            },
            locale,
          ),
          links: [...languageLinks(basePath(first), locale), ...mathLinks(sourceOf(first, locale))],
        };
  },
  component: () => (first === undefined ? null : <DocView page={first} />),
});
