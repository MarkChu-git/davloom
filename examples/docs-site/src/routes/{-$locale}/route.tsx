import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";
import { localeOfSegment } from "../../site";

// Each page has an address in every language: /docs in the first, /de/docs in German. A first
// segment that names no language is no page.
export const Route = createFileRoute("/{-$locale}")({
  beforeLoad: ({ params }) => {
    const locale = localeOfSegment(params.locale);
    if (locale === undefined) throw notFound();
    return { locale };
  },
  component: Outlet,
});
