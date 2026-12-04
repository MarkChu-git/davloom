import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";
import chineseFace from "../../styles/zh.css?url";
import { LocaleProvider } from "../../i18n/context";
import { DEFAULT_LOCALE, localeOfSegment } from "../../i18n/locale";

// Every page lives under an optional language segment: /docs is English and /zh/docs is Chinese.
// A first segment that names no language is no page of the site.
export const Route = createFileRoute("/{-$locale}")({
  beforeLoad: ({ params }) => {
    if (localeOfSegment(params.locale) === undefined) throw notFound();
  },
  // Geist has no Chinese glyphs, so the pages in Chinese also link a Chinese face.
  head: ({ params }) => ({
    links:
      localeOfSegment(params.locale) === "zh-CN" ? [{ rel: "stylesheet", href: chineseFace }] : [],
  }),
  component: () => (
    <LocaleProvider locale={localeOfSegment(Route.useParams().locale) ?? DEFAULT_LOCALE}>
      <Outlet />
    </LocaleProvider>
  ),
});
