import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DOC_PAGES, contentFile, markdownPath } from "../src/content/nav";
import { LOCALES } from "../src/i18n/locale";
import { llmsFullTxt, llmsTxt, sitemapXml } from "../src/content/seo";

// Writes what a search engine and a model read beside the pages: sitemap.xml, llms.txt and
// llms-full.txt, into the build the pages are in. Runs after `vite build`.
const client = resolve(import.meta.dirname, "../dist/client");
const root = resolve(import.meta.dirname, "../../..");

// The Markdown of each page, in each language, at the page's address with `.md` added.
const markdownFiles = LOCALES.flatMap((locale) =>
  DOC_PAGES.map(
    (page) =>
      [
        markdownPath(page, locale).slice(1),
        readFileSync(resolve(root, contentFile(page.file, locale)), "utf8"),
      ] as const,
  ),
);

for (const [file, text] of [
  ...markdownFiles,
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
