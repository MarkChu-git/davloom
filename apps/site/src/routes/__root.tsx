import { LinkProvider } from "@astryxdesign/core/Link";
import { Theme } from "@astryxdesign/core/theme";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { APPEARANCE_SCRIPT, useAppearanceMode } from "../components/appearance";
import { RouterLink } from "../components/RouterLink";
import globals from "../styles/globals.css?url";
import { LANGUAGE_SCRIPT, localeOfPath } from "../i18n/locale";
import { davloomSiteTheme } from "../theme/davloom-site";

// `lang` names the language the page is in, from its address, so screen readers and the browser's
// own features, such as hyphenation and font choice, read it right.
const Document = ({ children }: { children: ReactNode }) => {
  const lang = localeOfPath(useRouterState({ select: (state) => state.location.pathname }));
  return (
    <html lang={lang} data-astryx-theme={davloomSiteTheme.name} suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: LANGUAGE_SCRIPT }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
};

const Root = () => (
  <Theme theme={davloomSiteTheme} mode={useAppearanceMode()}>
    <LinkProvider component={RouterLink}>
      <Outlet />
    </LinkProvider>
  </Theme>
);

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "color-scheme", content: "light dark" },
      { title: "Davloom: your own WebDAV drive" },
      {
        name: "description",
        content:
          "Davloom is an open-source WebDAV storage server with a web Dashboard. It runs free on Cloudflare Workers or self-hosted with Docker.",
      },
    ],
    links: [
      { rel: "stylesheet", href: globals },
      ...(import.meta.env.DEV ? [{ rel: "stylesheet", href: "/virtual:stylex.css" }] : []),
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
    scripts: import.meta.env.DEV ? [{ type: "module", src: "/@id/virtual:stylex:runtime" }] : [],
  }),
  shellComponent: Document,
  component: Root,
});
