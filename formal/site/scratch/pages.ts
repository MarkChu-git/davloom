import { PRERENDERED_PATHS } from "/home/user/davloom/apps/site/src/content/nav";
import { REFERENCE_PATHS } from "/home/user/davloom/apps/site/src/api/spec";
import { SITE_PAGES } from "/home/user/davloom/apps/site/src/content/seo";
import { LOCALES, withLocale } from "/home/user/davloom/apps/site/src/i18n/locale";
const prerendered = new Set([...PRERENDERED_PATHS, ...REFERENCE_PATHS]);
const sitemap = new Set(SITE_PAGES.flatMap((p) => LOCALES.map((l) => withLocale(p, l))));
console.log({
  prerendered: prerendered.size,
  sitemap: sitemap.size,
  inSitemapNotPrerendered: [...sitemap].filter((p) => !prerendered.has(p)),
  prerenderedNotInSitemap: [...prerendered].filter((p) => !sitemap.has(p)),
});
