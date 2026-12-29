import {
  createAppearance,
  docsSidebarEntries,
  DocsChromeProvider,
  DocsShell,
} from "@davloom/docs-engine/chrome";
import { operationSidebarEntries } from "@davloom/docs-engine/reference";
import type { Operation } from "@davloom/docs-engine/openapi";
import type { SitePage } from "@davloom/docs-engine/site";
import { useRouter, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { nav, referenceHost, site } from "./site";

export const appearance = createAppearance("example-appearance");

/** The top bar and the sidebar around a page. */
export const Frame = ({
  children,
  page,
  operation,
}: {
  children: ReactNode;
  page?: SitePage | undefined;
  operation?: Operation | undefined;
}) => {
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  return (
    <DocsChromeProvider
      host={{
        pathname,
        navigate: (href) => router.navigate({ href }),
        replaceUrl: (href) => router.history.replace(href),
        // One language, so the bar has no language menu.
        languages: [],
        rememberLanguage: () => undefined,
        search: { load: () => import("./search").then(({ find }) => find) },
        appearance,
      }}
    >
      <DocsShell
        brand={{ name: site.name, href: "/docs" }}
        links={[]}
        navigation={{
          label: "Documentation",
          entries: [
            ...docsSidebarEntries(nav, { current: page, locale: "en" }),
            ...operationSidebarEntries(referenceHost, operation),
          ],
        }}
      >
        {children}
      </DocsShell>
    </DocsChromeProvider>
  );
};
