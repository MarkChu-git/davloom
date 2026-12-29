import { LinkProvider } from "@astryxdesign/core/Link";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { DocsLink, DocsNavigationProvider } from "@davloom/docs-engine/chrome";
import { createRootRoute, HeadContent, Outlet, Scripts, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { appearance } from "../Frame";
import styles from "../styles.css?url";

const Document = ({ children }: { children: ReactNode }) => (
  <html lang="en" data-astryx-theme={neutralTheme.name} suppressHydrationWarning>
    <head>
      <HeadContent />
      <script dangerouslySetInnerHTML={{ __html: appearance.script }} />
    </head>
    <body>
      {children}
      <Scripts />
    </body>
  </html>
);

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
  notFoundComponent: () => <p>This page does not exist.</p>,
});
