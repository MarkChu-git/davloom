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
import { NotFound } from "../components/NotFound";
import { RouterLink } from "../components/RouterLink";
import geistFace from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import geistMonoFace from "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url";
import globals from "../styles/globals.css?url";
import chineseFace from "../styles/zh.css?url";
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
        {/* Geist has no Chinese glyphs, so the pages in Chinese also link a Chinese face. It is
            written here, from the address, and not by a route's head: the page of an address that
            matches no route, such as /zh/old-page, is Chinese too, and must hydrate as served. */}
        {lang === "zh-CN" ? (
          <link rel="stylesheet" href={chineseFace} precedence="default" />
        ) : null}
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
      // The text and the code are set in these two files, so they are asked for with the page and
      // not once the stylesheet has been read: a face that arrives late changes the size of every
      // line that was set in the fallback, and the page moves under the reader.
      { rel: "preload", href: geistFace, as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      {
        rel: "preload",
        href: geistMonoFace,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      ...(import.meta.env.DEV ? [{ rel: "stylesheet", href: "/virtual:stylex.css" }] : []),
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
    ],
    scripts: import.meta.env.DEV ? [{ type: "module", src: "/@id/virtual:stylex:runtime" }] : [],
  }),
  notFoundComponent: NotFound,
  shellComponent: Document,
  component: Root,
});
