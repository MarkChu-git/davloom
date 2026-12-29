import { LinkProvider } from "@astryxdesign/core/Link";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { DocsLink, DocsNavigationProvider } from "@davloom/docs-engine/chrome";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { appearance } from "../Frame";
import { dirOf, LANGUAGE_SCRIPT, localeOfPath } from "../site";
import styles from "../styles.css?url";
import { WORDS } from "../words";

/** The language the address is in. */
const useLocale = () =>
  localeOfPath(useRouterState({ select: (state) => state.location.pathname }));

const Document = ({ children }: { children: ReactNode }) => {
  const locale = useLocale();
  return (
    <html
      lang={locale}
      dir={dirOf(locale)}
      data-astryx-theme={neutralTheme.name}
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: appearance.script }} />
        {/* The development server and the browser each compile the function this text is made from. */}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: LANGUAGE_SCRIPT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
};

const Root = () => {
  const router = useRouter();
  return (
    <Theme theme={neutralTheme} mode={appearance.useMode()}>
      <DocsNavigationProvider navigate={(href) => router.navigate({ href })}>
        <LinkProvider component={DocsLink}>
          <Outlet />
        </LinkProvider>
      </DocsNavigationProvider>
    </Theme>
  );
};

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
    ],
    links: [{ rel: "stylesheet", href: styles }],
  }),
  shellComponent: Document,
  component: Root,
  notFoundComponent: () => <p>{WORDS[useLocale()].missing}</p>,
});
