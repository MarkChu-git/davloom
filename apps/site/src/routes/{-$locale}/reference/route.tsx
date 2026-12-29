import { createFileRoute, Outlet, useChildMatches } from "@tanstack/react-router";
import { referenceNavigation } from "../../../components/Sidebars";
import { SiteShell } from "../../../components/SiteShell";
import { useT } from "../../../i18n/context";

/** One element, so a move to another operation hands the shell the same one. */
const PAGE = <Outlet />;

/** The frame around the API reference, which stays while a reader moves between its pages. */
const Reference = () => {
  const { locale } = useT();
  const operation = useChildMatches({
    select: ([child]) =>
      child?.routeId === "/{-$locale}/reference/$" ? child.loaderData : undefined,
  });
  return (
    <SiteShell navigation={referenceNavigation(operation, locale)} section="reference">
      {PAGE}
    </SiteShell>
  );
};

export const Route = createFileRoute("/{-$locale}/reference")({ component: Reference });
