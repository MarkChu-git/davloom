import { mathLinks } from "@davloom/docs-engine/math";
import { createFileRoute } from "@tanstack/react-router";
import { DocView } from "../../../components/DocView";
import { sourceOf, titleOf } from "../../../content/docs";
import { loadDocRoute } from "../../../content/load";
import { basePath, pageBySlug, pageText } from "../../../content/nav";
import { languageLinks, pageMeta } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";

const first = pageBySlug("");

export const Route = createFileRoute("/{-$locale}/docs/")({
  loader: async ({ params, preload, location, abortController }) => {
    if (first !== undefined) {
      await loadDocRoute(first, localeOfSegment(params.locale) ?? DEFAULT_LOCALE, {
        preload,
        href: location.href,
        signal: abortController.signal,
      });
    }
    return first;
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
