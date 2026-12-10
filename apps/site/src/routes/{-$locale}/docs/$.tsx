import { loadMathFor, mathLinks } from "@davloom/docs-engine/math";
import { loadMermaidFor } from "@davloom/docs-engine/mermaid";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { DocView } from "../../../components/DocView";
import { sourceOf, titleOf } from "../../../content/docs";
import { mermaidHost } from "../../../content/mermaid";
import { basePath, pageBySlug, pageText } from "../../../content/nav";
import { languageLinks, pageMeta } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";

export const Route = createFileRoute("/{-$locale}/docs/$")({
  loader: async ({ params }) => {
    const page = pageBySlug(params["_splat"] ?? "");
    if (page === undefined) throw notFound();
    const source = sourceOf(page, localeOfSegment(params.locale) ?? DEFAULT_LOCALE);
    await Promise.all([loadMathFor(source), loadMermaidFor(source, mermaidHost)]);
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
