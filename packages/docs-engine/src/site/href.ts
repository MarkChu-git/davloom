// What a link's address is: on this site or another, and whether a sidebar may carry it. Browsers
// drop tabs and line breaks from an address and read a backslash as a slash, so `/\evil.com` and
// `/<tab>/evil.com` go to another site as `//evil.com` does.

/** An address as a browser reads it: tabs and line breaks taken out, leading spaces too. */
const asRead = (href: string): string => href.replaceAll(/[\t\n\r]/g, "").trimStart();

/** Whether an address starts with two slashes, either way round: another site, by its host. */
const startsWithHost = (href: string): boolean => {
  const first = href.charAt(0);
  const second = href.charAt(1);
  return first === "\\" || (first === "/" && (second === "/" || second === "\\"));
};

/**
 * The scheme of an address in lower case (`https` of `https://…`), or `undefined` when it has none:
 * a letter, then letters, digits, `+`, `-` or `.`, then a colon.
 */
export const schemeOf = (href: string): string | undefined => {
  const colon = href.indexOf(":");
  if (colon < 1) return undefined;
  for (let at = 0; at < colon; at++) {
    const ch = href.charAt(at);
    const letter = (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
    if (!letter && (at === 0 || !((ch >= "0" && ch <= "9") || "+-.".includes(ch)))) {
      return undefined;
    }
  }
  return href.slice(0, colon).toLowerCase();
};

/** Whether a link goes to another site, as Fumadocs' `Link` decides when it is not told. */
export const isExternalHref = (href: string): boolean => {
  const read = asRead(href);
  return startsWithHost(read) || schemeOf(read) !== undefined;
};

/** The schemes a link of the sidebar may have. */
const LINK_SCHEMES = new Set(["http", "https", "mailto"]);

/**
 * Why a link of the sidebar may not have an address, or `undefined` when it may: it is a path from
 * the site's root (`/reference`), an address of another site over http or https, or an email
 * address (`mailto:`).
 */
export const linkHrefProblem = (href: string): string | undefined => {
  if (href.trim() === "") return "has no address";
  // oxlint-disable-next-line no-control-regex -- control characters are what this looks for
  if (/[\u0000-\u001f\u007f]/.test(href)) return "has a control character in its address";
  if (href.startsWith("\\") || href.startsWith("/\\")) {
    return `has the address ${href}, which a browser reads as another site's: write it as // or https://`;
  }
  const scheme = href.startsWith("//") ? "https" : schemeOf(href);
  if (scheme !== undefined) {
    if (!LINK_SCHEMES.has(scheme)) {
      return `has the address ${href}, whose scheme ${scheme}: is not http:, https: or mailto:`;
    }
    const absolute = href.startsWith("//") ? `https:${href}` : href;
    return URL.canParse(absolute)
      ? undefined
      : `has the address ${href}, which is not a whole address`;
  }
  return href.startsWith("/")
    ? undefined
    : `has the address ${href}, which is not a path from the site's root: start it with /`;
};
