import { LinkProvider } from "@astryxdesign/core/Link";
import { Theme } from "@astryxdesign/core/theme";
import { DocsLink, DocsNavigationProvider } from "@davloom/docs-engine/chrome";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useCallback, type ReactNode } from "react";
import { APPEARANCE_SCRIPT, useAppearanceMode } from "../components/appearance";
import { NotFound } from "../components/NotFound";
import geistFace from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
import geistMonoFace from "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url";
import globals from "../styles/globals.css?url";
import chineseFace from "../styles/zh.css?url";
import { LANGUAGE_SCRIPT, dirOf, localeOfPath } from "../i18n/locale";
import { davloomSiteTheme } from "../theme/davloom-site";

// `lang` names the language the page is in, from its address, so screen readers and the browser's
// own features, such as hyphenation and font choice, read it right.
const Document = ({ children }: { children: ReactNode }) => {
  const lang = localeOfPath(useRouterState({ select: (state) => state.location.pathname }));
  return (
    <html
      lang={lang}
      dir={dirOf(lang)}
      data-astryx-theme={davloomSiteTheme.name}
      suppressHydrationWarning
    >
      <head>
        <HeadContent />
        {/* Geist has no Chinese glyphs, so the pages in Chinese also link a Chinese face. It is
            written here, from the address, and not by a route's head: the page of an address that
            matches no route, such as /zh/old-page, is Chinese too, and must hydrate as served. */}
        {lang === "zh-CN" ? (
          <link rel="stylesheet" href={chineseFace} precedence="default" />
        ) : null}
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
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

/**
 * Every Astryx link renders through the engine's `DocsLink`, which goes to a path of the site
 * through the router instead of reloading the page. The router is all it asks of this site, so
 * the rest of what the engine's chrome asks for (`SiteChrome`) loads with the frame, not here.
 */
export const RouterLinks = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  const navigate = useCallback((href: string) => router.navigate({ href }), [router]);
  return (
    <DocsNavigationProvider navigate={navigate}>
      <LinkProvider component={DocsLink}>{children}</LinkProvider>
    </DocsNavigationProvider>
  );
};

const Root = () => (
  <Theme theme={davloomSiteTheme} mode={useAppearanceMode()}>
    <RouterLinks>
      <Outlet />
    </RouterLinks>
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
