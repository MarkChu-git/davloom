import { createFileRoute } from "@tanstack/react-router";
import { ReferenceIndex } from "../../../components/ReferenceIndex";
import { languageLinks, pageMeta } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";
import { translator } from "../../../i18n/translate";

export const Route = createFileRoute("/{-$locale}/reference/")({
  head: ({ params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    const t = translator(locale);
    return {
      meta: pageMeta(
        { title: t("ref.suffix"), description: t("ref.description"), path: "/reference" },
        locale,
      ),
      links: languageLinks("/reference", locale),
    };
  },
  component: ReferenceIndex,
});
