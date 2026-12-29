import { writeSiteFiles } from "@davloom/docs-engine/build";
import { join } from "node:path";
import { nav, seo } from "../src/site";

// The Markdown of each page, sitemap.xml, robots.txt, llms.txt and llms-full.txt.
const root = join(import.meta.dirname, "..");
await writeSiteFiles({ nav, seo, root, outDir: join(root, "dist/client") });
