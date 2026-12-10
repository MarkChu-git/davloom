import { createMdxPages, type MdxModule } from "@davloom/docs-engine/mdx/pages";

// The pages written in MDX, each a script of its own that loads when its page is shown. DocView
// imports this module to draw them, and a route's loader imports it only for an MDX page
// (`loadDocPage` in ./load), so the first script of the other pages, the landing page's included,
// has none of it. It holds no component, the components the MDX pages name are in DocView, and
// imports no other module of the site, so the bundler splits the site's scripts as it would without it.

const CONTENT = "../../content/";

export const mdxPages = createMdxPages(
  Object.fromEntries(
    Object.entries(import.meta.glob<MdxModule>("../../content/**/*.mdx")).map(([path, load]) => [
      `apps/site/content/${path.slice(CONTENT.length)}`,
      load,
    ]),
  ),
);
