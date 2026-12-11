import { mathLinks } from "@davloom/docs-engine/math";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { DocView } from "../../../components/DocView";
import { sourceOf, titleOf } from "../../../content/docs";
import { loadDocRoute } from "../../../content/load";
import { basePath, pageBySlug, pageText } from "../../../content/nav";
import { languageLinks, pageMeta } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";

export const Route = createFileRoute("/{-$locale}/docs/$")({
  loader: async ({ params, preload, location, abortController }) => {
    const page = pageBySlug(params["_splat"] ?? "");
    if (page === undefined) throw notFound();
    await loadDocRoute(page, localeOfSegment(params.locale) ?? DEFAULT_LOCALE, {
      preload,
      href: location.href,
      signal: abortController.signal,
    });
    return page;
  },
  head: ({ loaderData, params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    return loaderData === undefined
      ? {}
      : {
          meta: pageMeta(
            {
              title: `${titleOf(loaderData, locale)} | Davloom`,
              description: pageText(loaderData, locale).description,
              path: basePath(loaderData),
            },
            locale,
          ),
          links: [
            ...languageLinks(basePath(loaderData), locale),
            ...mathLinks(sourceOf(loaderData, locale)),
          ],
        };
  },
  component: () => <DocView page={Route.useLoaderData()} />,
});
