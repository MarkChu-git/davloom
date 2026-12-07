import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import stylex from "@stylexjs/unplugin/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { REFERENCE_PATHS } from "./src/api/spec";
import { DOC_PAGES, PRERENDERED_PATHS, contentFile } from "./src/content/nav";
import { LOCALES, withLocale } from "./src/i18n/locale";

const root = resolve(import.meta.dirname, "../..");

// The date of the last commit of each documentation file, for "Last updated". A file git does not
// know, or a checkout with no history, has none, and its page shows none.
const docDates = Object.fromEntries(
  LOCALES.flatMap((locale) => DOC_PAGES.map((page) => contentFile(page.file, locale))).flatMap(
    (file) => {
      try {
        const date = execFileSync("git", ["log", "-1", "--format=%cI", "--", file], {
          cwd: root,
          encoding: "utf8",
        }).trim();
        return date === "" ? [] : [[file, date]];
      } catch {
        return [];
      }
    },
  ),
);

export default defineConfig({
  define: { DAVLOOM_DOC_DATES: JSON.stringify(docDates) },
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
