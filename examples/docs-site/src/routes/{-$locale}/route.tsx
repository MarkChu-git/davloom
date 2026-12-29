import { createFileRoute, notFound, Outlet, useChildMatches } from "@tanstack/react-router";
import { Frame } from "../../Frame";
import { localeOfSegment, reference } from "../../site";

/** The top bar and the sidebar, which stay while a reader moves from page to page. */
const Layout = () => {
  const { locale } = Route.useRouteContext();
  const at = useChildMatches({ select: ([child]) => child });
  return (
    <Frame
      locale={locale}
      page={at?.routeId === "/{-$locale}/docs/$" ? at.loaderData : undefined}
      operation={
        at?.routeId === "/{-$locale}/api/$"
          ? reference.operationBySlug(at.loaderData?.slug ?? "")
          : undefined
      }
    >
      <Outlet />
    </Frame>
  );
};

// Each page has an address in every language: /docs in the first, /de/docs in German. A first
// segment that names no language is no page.
export const Route = createFileRoute("/{-$locale}")({
  beforeLoad: ({ params }) => {
    const locale = localeOfSegment(params.locale);
    if (locale === undefined) throw notFound();
    return { locale };
  },
  component: Layout,
});
