import stylex from "@stylexjs/unplugin/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { REFERENCE_PATHS } from "./src/api/spec";
import { PRERENDERED_PATHS } from "./src/content/nav";
import { LOCALES, withLocale } from "./src/i18n/locale";

export default defineConfig({
  plugins: [
    stylex({
      useCSSLayers: true,
      // Astryx ships compiled without debug, so its style keys are bare hashes; see the same
      // setting in apps/web/vite.config.ts.
      debug: false,
      unstable_moduleResolution: { type: "commonJS" },
    }),
    tanstackStart({
      // Every page is rendered to an HTML file of its own at build time, the landing page and each
      // page of the documentation and of the API reference, so the site is static files and needs no Worker code.
      prerender: { enabled: true, crawlLinks: false },
      pages: [
        ...PRERENDERED_PATHS,
        ...REFERENCE_PATHS,
        // 404.html and zh/404.html: Cloudflare serves the nearest one for an address with no file.
        ...LOCALES.map((locale) => withLocale("/404", locale)),
      ].map((path) => ({
        path,
        // `/docs/quickstart` becomes docs/quickstart.html, which Workers static assets serve at
        // /docs/quickstart; `/` becomes index.html.
        prerender: { enabled: true, autoSubfolderIndex: path === "/" },
      })),
    }),
    react(),
  ],
});
