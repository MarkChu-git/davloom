import { createFileRoute } from "@tanstack/react-router";
import { ReferenceIndex } from "../../../components/ReferenceIndex";
import { languageLinks } from "../../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../../i18n/locale";
import { translator } from "../../../i18n/translate";

export const Route = createFileRoute("/{-$locale}/reference/")({
  head: ({ params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    const t = translator(locale);
    return {
      meta: [{ title: t("ref.suffix") }, { name: "description", content: t("ref.description") }],
      links: languageLinks("/reference", locale),
    };
  },
  component: ReferenceIndex,
});
