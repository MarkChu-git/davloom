import { createFileRoute, notFound } from "@tanstack/react-router";
import { DocView } from "../../../components/DocView";
import { titleOf } from "../../../content/docs";
import { basePath, pageBySlug } from "../../../content/nav";
import { languageLinks } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";
import { pageText } from "../../../i18n/messages/content";

export const Route = createFileRoute("/{-$locale}/docs/$")({
  loader: ({ params }) => {
    const page = pageBySlug(params["_splat"] ?? "");
    if (page === undefined) throw notFound();
    return page;
  },
  head: ({ loaderData, params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    return loaderData === undefined
      ? {}
      : {
          meta: [
            { title: `${titleOf(loaderData, locale)} | Davloom` },
            { name: "description", content: pageText(loaderData, locale).description },
          ],
          links: languageLinks(basePath(loaderData), locale),
        };
  },
  component: () => <DocView page={Route.useLoaderData()} />,
});
