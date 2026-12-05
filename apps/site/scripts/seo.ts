import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { contentFile } from "../src/content/nav";
import { llmsFullTxt, llmsTxt, sitemapXml } from "../src/content/seo";

// Writes what a search engine and a model read beside the pages: sitemap.xml, llms.txt and
// llms-full.txt, into the build the pages are in. Runs after `vite build`.
const client = resolve(import.meta.dirname, "../dist/client");
const root = resolve(import.meta.dirname, "../../..");

for (const [file, text] of [
  ["sitemap.xml", sitemapXml()],
  ["llms.txt", llmsTxt()],
  [
    "llms-full.txt",
    llmsFullTxt((page) => readFileSync(resolve(root, contentFile(page.file, "en")), "utf8")),
  ],
] as const) {
  await Bun.write(resolve(client, file), text);
  console.log(`[ok] dist/client/${file}`);
}
