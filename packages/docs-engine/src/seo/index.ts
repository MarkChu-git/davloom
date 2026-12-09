// What a search engine and a model read beside a site's pages: sitemap.xml, robots.txt, llms.txt
// and llms-full.txt, as pure functions of the site's navigation. A build script writes them.

export { createSeo } from "./seo";
export type { DocsSeo, DocsSeoConfig, LlmsEntry } from "./seo";
