import {
  createAppearance,
  docsSidebarEntries,
  DocsChromeProvider,
  DocsShell,
} from "@davloom/docs-engine/chrome";
import { DocsEngineProvider } from "@davloom/docs-engine/i18n";
import { operationSidebarEntries } from "@davloom/docs-engine/reference";
import type { Operation } from "@davloom/docs-engine/openapi";
import type { SitePage } from "@davloom/docs-engine/site";
import { useRouter, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { content } from "./content";
import { type Locale, LOCALES, nav, referenceHost, site, withLocale } from "./site";
import { WORDS } from "./words";

export const appearance = createAppearance("docs-appearance");

/** The top bar and the sidebar around every page, and which entry of the sidebar is current. */
export const Frame = ({
  children,
  locale,
  page,
  operation,
}: {
  children: ReactNode;
  locale: Locale;
  page?: SitePage | undefined;
  operation?: Operation | undefined;
}) => {
  const router = useRouter();
  const { pathname, hash } = useRouterState({ select: (state) => state.location });
  return (
    <DocsEngineProvider locale={locale}>
      <DocsChromeProvider
        host={{
          pathname,
          navigate: (href) => router.navigate({ href }),
          replaceUrl: (href) => router.history.replace(href),
          // The top bar shows a language menu when there is more than one.
          languages: content.languageChoices(pathname, hash),
          rememberLanguage: nav.locales.rememberLanguage,
          settleFragment: content.settleFragment,
          search: { load: () => import("./search").then(({ find }) => find) },
          appearance,
        }}
      >
        <DocsShell
          brand={{ name: site.name, href: withLocale("/", locale) }}
          links={[]}
          navigation={{
            label: WORDS[locale].documentation,
            entries: [
              ...docsSidebarEntries(nav, { current: page, locale }),
              ...operationSidebarEntries(referenceHost(locale), operation),
            ],
          }}
        >
          {children}
        </DocsShell>
      </DocsChromeProvider>
    </DocsEngineProvider>
  );
};
