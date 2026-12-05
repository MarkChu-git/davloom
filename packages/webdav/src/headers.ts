import type { RangeSpec } from "@davloom/laws";

export type Depth = "0" | "1" | "infinity";

/** Reads the Depth header; undefined when it is absent, null when it is malformed. */
export const parseDepth = (header: string | null): Depth | null | undefined => {
  if (header === null) return undefined;
  const value = header.trim().toLowerCase();
  return value === "0" || value === "1" || value === "infinity" ? value : null;
};

/** Reads the Overwrite header (RFC 4918 §10.6): T when absent, null when malformed. */
export const parseOverwrite = (header: string | null): boolean | null => {
  if (header === null) return true;
  const value = header.trim().toUpperCase();
  return value === "T" ? true : value === "F" ? false : null;
};

const DIGITS = /^\d+$/;

/**
 * Reads a Range header with one byte range. Any other form, including several ranges, gives null,
 * and the server then ignores the header and sends the whole representation (RFC 9110 §14.2).
 */
export const parseRange = (header: string | null): RangeSpec | null => {
  if (header === null) return null;
  const match = /^\s*bytes\s*=\s*([^,]*)$/i.exec(header);
  if (!match) return null;
  const spec = (match[1] ?? "").trim();
  const dash = spec.indexOf("-");
  if (dash === -1) return null;
  const first = spec.slice(0, dash).trim();
  const last = spec.slice(dash + 1).trim();
  if (first === "") {
    return DIGITS.test(last) ? { kind: "suffix", length: Number(last) } : null;
  }
  if (!DIGITS.test(first)) return null;
  if (last === "") return { kind: "from", first: Number(first) };
  // Compared exactly: above 2^53 two different digit strings can give the same Number.
  if (!DIGITS.test(last) || BigInt(last) < BigInt(first)) return null;
  return { kind: "from-to", first: Number(first), last: Number(last) };
};

export interface EntityTag {
  readonly weak: boolean;
  readonly tag: string;
}

/** Reads If-Match or If-None-Match: `*`, a list of entity tags, or null when malformed. */
export const parseEntityTags = (header: string): "*" | EntityTag[] | null => {
  const value = header.trim();
  if (value === "*") return "*";
  // A list may hold empty elements, which recipients must accept and skip (RFC 9110 §5.6.1). A tag
  // may itself hold a comma, so the list is scanned rather than split.
  const tags: EntityTag[] = [];
  const tag = /(W\/)?"([^"]*)"/y;
  let position = 0;
  for (;;) {
    while (position < value.length && /[\s,]/.test(value[position] ?? "")) position += 1;
    if (position >= value.length) break;
    tag.lastIndex = position;
    const match = tag.exec(value);
    if (!match) return null;
    tags.push({ weak: match[1] !== undefined, tag: match[2] ?? "" });
    position = tag.lastIndex;
    while (position < value.length && /\s/.test(value[position] ?? "")) position += 1;
    if (position < value.length && value[position] !== ",") return null;
  }
  return tags.length > 0 ? tags : null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = `(?<month>${MONTHS.join("|")})`;
const CLOCK = "(?<hour>\\d{2}):(?<minute>\\d{2}):(?<second>\\d{2})";
const DAY_NAME = "(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)";
const LONG_DAY_NAME = "(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)";
// The three HTTP-date formats a recipient must accept (RFC 9110 §5.6.7).
const HTTP_DATES = [
  new RegExp(`^${DAY_NAME}, (?<day>\\d{2}) ${MONTH} (?<year>\\d{4}) ${CLOCK} GMT$`),
  new RegExp(`^${LONG_DAY_NAME}, (?<day>\\d{2})-${MONTH}-(?<year>\\d{2}) ${CLOCK} GMT$`),
  new RegExp(`^${DAY_NAME} ${MONTH} (?<day>[ \\d]\\d) ${CLOCK} (?<year>\\d{4})$`),
];

/**
 * An HTTP date in milliseconds, or null for any other value, which a recipient ignores (RFC 9110
 * §13.1.3, §13.1.4). `Date.parse` is not used: it also reads "0", "garbage 5" and "31 Feb".
 */
export const parseHttpDate = (header: string | null): number | null => {
  if (header === null) return null;
  const value = header.trim();
  for (const format of HTTP_DATES) {
    const found = format.exec(value)?.groups;
    if (!found) continue;
    const day = Number(found.day);
    const hour = Number(found.hour);
    const minute = Number(found.minute);
    const second = Number(found.second);
    let year = Number(found.year);
    // A two-digit year of the rfc850-date is 20yy below 50 and 19yy from 50 on, as Date.parse reads it.
    if (found.year?.length === 2) year += year < 50 ? 2000 : 1900;
    const month = MONTHS.indexOf(found.month ?? "");
    // Not Date.UTC, which reads the years 0 to 99 as 1900 to 1999.
    const date = new Date(0);
    date.setUTCFullYear(year, month, day);
    date.setUTCHours(hour, minute, second);
    // An hour above 23, a minute or second above 59 or a day the month lacks rolls over.
    const ok =
      hour <= 23 &&
      minute <= 59 &&
      second <= 59 &&
      date.getUTCDate() === day &&
      date.getUTCMonth() === month;
    return ok ? date.getTime() : null;
  }
  return null;
};

/** Truncates to whole seconds, the resolution of HTTP dates. */
export const toSeconds = (time: number) => Math.floor(time / 1000);
