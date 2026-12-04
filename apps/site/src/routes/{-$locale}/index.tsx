import { createFileRoute } from "@tanstack/react-router";
import { Landing } from "../../components/Landing";
import { SiteShell } from "../../components/SiteShell";
import { languageLinks } from "../../i18n/head";
import { DEFAULT_LOCALE, localeOfSegment } from "../../i18n/locale";
import { translator } from "../../i18n/translate";

const Home = () => (
  <SiteShell section="home">
    <Landing />
  </SiteShell>
);

export const Route = createFileRoute("/{-$locale}/")({
  head: ({ params }) => {
    const locale = localeOfSegment(params.locale) ?? DEFAULT_LOCALE;
    const t = translator(locale);
    return {
      meta: [{ title: t("meta.title") }, { name: "description", content: t("meta.description") }],
      links: languageLinks("/", locale),
    };
  },
  component: Home,
});
