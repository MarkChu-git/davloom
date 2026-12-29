import { createFileRoute, Outlet, useChildMatches } from "@tanstack/react-router";
import { docsNavigation } from "../../../components/Sidebars";
import { SiteShell } from "../../../components/SiteShell";
import { useT } from "../../../i18n/context";

/** One element, so a move to another page hands the shell the same one. */
const PAGE = <Outlet />;

/** The frame around every page of the documentation, which stays while a reader moves between them. */
const Docs = () => {
  const { locale } = useT();
  const current = useChildMatches({
    select: ([child]) => {
      if (child?.routeId === "/{-$locale}/docs/graph") return "graph";
      const isPage =
        child?.routeId === "/{-$locale}/docs/" || child?.routeId === "/{-$locale}/docs/$";
      return isPage ? child.loaderData : undefined;
    },
  });
  return (
    <SiteShell navigation={docsNavigation(current, locale)} section="docs">
      {PAGE}
    </SiteShell>
  );
};

export const Route = createFileRoute("/{-$locale}/docs")({ component: Docs });
