import { writeSiteFiles } from "@davloom/docs-engine/build";
import { resolve } from "node:path";
import { nav } from "../src/content/nav";
import { seo } from "../src/content/seo";

// Writes what a search engine and a model read beside the pages: the Markdown of each page,
// sitemap.xml, robots.txt, llms.txt and llms-full.txt, into the build the pages are in. Runs after
// `vite build`. The engine does the writing; this site gives it its navigation and where its files are.
await writeSiteFiles({
  nav,
  seo,
  root: resolve(import.meta.dirname, "../../.."),
  outDir: resolve(import.meta.dirname, "../dist/client"),
});
