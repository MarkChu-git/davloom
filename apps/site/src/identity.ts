import type { DocsHeadSite, DocsLanguages } from "@davloom/docs-engine/site";

// What names the website, apart from its pages: the languages and the address, which the modules
// that load before the first page of documentation (the languages' addresses, the head of every
// page) need. site.ts adds the pages to it; they stay out of here so that a visitor of the landing
// page does not download the list of pages. Pure data, as site.ts is.

/** The site's two languages, as BCP 47 tags: the value of <html lang> and of Intl's locale. */
export type Locale = "en" | "zh-CN";

/** The repository the documentation describes; links to files that are not pages point into it. */
export const REPOSITORY_URL = "https://github.com/MarkChu-git/davloom";

/** Where the site is served, for the absolute addresses of its canonical and alternate links. */
export const SITE_URL = "https://davloom.hanyang.app";

// The default language has no segment in its addresses: /docs is English and /zh/docs is Chinese.
export const languages: DocsLanguages<Locale> = {
  default: "en",
  list: [
    { tag: "en", segment: "", name: "English", ogLocale: "en_US" },
    { tag: "zh-CN", segment: "zh", name: "简体中文", ogLocale: "zh_CN" },
  ],
  storageKey: "davloom-site-language",
};

/** What the head of a page says of the site; the picture is the landing page's, 1200 by 630. */
export const identity: DocsHeadSite<Locale> = {
  name: "Davloom",
  origin: SITE_URL,
  languages,
  shareImage: { path: "/og.png", width: 1200, height: 630 },
};
