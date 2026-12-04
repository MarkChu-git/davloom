import { createFileRoute } from "@tanstack/react-router";
import { DocView } from "../../../components/DocView";
import { titleOf } from "../../../content/docs";
import { basePath, pageBySlug } from "../../../content/nav";
import { languageLinks } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";
import { pageText } from "../../../i18n/messages/content";

const first = pageBySlug("");

export const Route = createFileRoute("/{-$locale}/docs/")({
  head: ({ params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    return first === undefined
      ? {}
      : {
          meta: [
            { title: `${titleOf(first, locale)} | Davloom` },
            { name: "description", content: pageText(first, locale).description },
          ],
          links: languageLinks(basePath(first), locale),
        };
  },
  component: () => (first === undefined ? null : <DocView page={first} />),
});
