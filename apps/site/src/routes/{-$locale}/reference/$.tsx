import { createFileRoute, notFound } from "@tanstack/react-router";
import { operationBySlug, referencePath } from "../../../api/spec";
import { Endpoint } from "../../../components/Endpoint";
import { languageLinks } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";
import { operationText } from "../../../i18n/messages/content";
import { translator } from "../../../i18n/translate";

export const Route = createFileRoute("/{-$locale}/reference/$")({
  loader: ({ params }) => {
    const operation = operationBySlug(params["_splat"] ?? "");
    if (operation === undefined) throw notFound();
    return operation;
  },
  head: ({ loaderData, params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    if (loaderData === undefined) return {};
    const text = operationText(loaderData, locale);
    return {
      meta: [
        { title: `${text.title} | ${translator(locale)("ref.suffix")}` },
        {
          name: "description",
          content: `${loaderData.method} ${loaderData.path}: ${text.summary}.`,
        },
      ],
      links: languageLinks(referencePath(loaderData), locale),
    };
  },
  component: () => <Endpoint operation={Route.useLoaderData()} />,
});
