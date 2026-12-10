import { createFileRoute } from "@tanstack/react-router";
import { GraphPage } from "../../../components/GraphPage";
import { GRAPH_PATH } from "../../../content/nav";
import { languageLinks, pageMeta } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";
import { translator } from "../../../i18n/translate";

export const Route = createFileRoute("/{-$locale}/docs/graph")({
  head: ({ params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    const t = translator(locale);
    return {
      meta: pageMeta(
        {
          title: `${t("graph.title")} | Davloom`,
          description: t("graph.description"),
          path: GRAPH_PATH,
        },
        locale,
      ),
      links: languageLinks(GRAPH_PATH, locale),
    };
  },
  component: GraphPage,
});
