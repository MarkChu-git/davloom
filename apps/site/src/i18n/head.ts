import { createHead } from "@davloom/docs-engine/site";
import { identity } from "../identity";

// The links and tags of a page's head, from the site's name, address and picture (site.ts).
const head = createHead(identity);

/** The picture a link to the site shows in a chat or a feed: the landing page, 1200 by 630. */
export const SHARE_IMAGE = head.shareImage ?? "";

/**
 * The links in a page's head that tell a search engine where the page lives and where its
 * translations are: its own address, an address for each language, and the English one for a reader
 * of no language the site has. `path` is the page without a language segment, such as `/docs`.
 */
export const languageLinks = head.languageLinks;

/**
 * The tags of a page's head: its title and description for a search engine, and the same for a
 * link shared in a chat or a feed (Open Graph and Twitter), in the language the page is in.
 */
export const pageMeta = head.pageMeta;
