import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { PATHS } from "./src/site.ts";

export default defineConfig({
  // The engine imports its formula styles, which only Vite can read, so Vite builds it for the
  // server too.
  ssr: { noExternal: ["@davloom/docs-engine"] },
  plugins: [
    tanstackStart({
      prerender: { enabled: true, crawlLinks: false },
      pages: PATHS.map((path) => ({
        path,
        prerender: { enabled: true, autoSubfolderIndex: false },
      })),
    }),
    react(),
  ],
});
