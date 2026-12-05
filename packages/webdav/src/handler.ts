import {
  isWithin,
  parentOf,
  pathKey,
  type DeadProperty,
  type Entry,
  type Path,
  type StorageBackend,
  type Quota,
  type StorageFailure,
  type StorageResult,
} from "@davloom/core";
import {
  decideUnlock,
  evaluatePreconditions,
  failureStatus,
  ifState,
  lockGate,
  propertySource,
  ifRangeValid,
  lockTimeout,
  readsDeadProperties,
  resolveRange,
  transferFailureStatus,
  transferGate,
  type Check,
  type DepthHeader,
  type IfClause,
  type IfState,
} from "@davloom/laws";
import {
  parseDepth,
  parseEntityTags,
  parseHttpDate,
  parseOverwrite,
  parseRange,
  toSeconds,
  type Depth,
  type EntityTag,
} from "./headers";
import {
  conflicts,
  covers,
  parseIfHeader,
  type Lock,
  type LockCheck,
  type LockScope,
  type LockStore,
} from "./locks";
import { contentTypeFor, runsInBrowser } from "./mime";
import { hrefOf, parseDavPath, parseDestination } from "./paths";
import {
  childElements,
  clark,
  DAV,
  escapeText,
  findChild,
  isElement,
  parseClark,
  parseXml,
  serializeElement,
  XML_LIMITS,
  type XmlElement,
} from "./xml";

/** The WebDAV entry point. It depends on nothing but Web standard types, so it can run anywhere. */
export type WebDavHandler = (request: Request) => Response | Promise<Response>;

export interface AuthorizeRequest {
  readonly method: string;
  readonly target: Path;
  readonly destination: Path | null;
}

export interface WebDavOptions {
  /** The URL path under which the namespace is served, without a trailing slash, e.g. `/dav`. */
  readonly basePath: string;
  readonly storage: StorageBackend;
  /** Enables Class 2 (LOCK and UNLOCK). Without it the server advertises Class 1 only. */
  readonly locks?: LockStore;
  /** Decides whether the request's credential may make the request; denied requests get 403. */
  readonly authorize?: (request: AuthorizeRequest) => boolean;
  readonly now?: () => number;
  /** The longest lock timeout granted, in seconds. */
  readonly maxLockTimeout?: number;
  /** The largest file a PUT may write, in bytes. */
  readonly maxFileSize?: number;
}

const XML_TYPE = "application/xml; charset=utf-8";
const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  423: "Locked",
  424: "Failed Dependency",
};
const CLASS_1_METHODS = "OPTIONS, GET, HEAD, PUT, DELETE, MKCOL, COPY, MOVE, PROPFIND, PROPPATCH";

const empty = (status: number, headers?: HeadersInit) => new Response(null, { status, headers });

const xmlDocument = (body: string) => `<?xml version="1.0" encoding="utf-8"?>\n${body}`;

const xmlResponse = (status: number, body: string, headers?: Record<string, string>) =>
  new Response(xmlDocument(body), {
    status,
    headers: { "content-type": XML_TYPE, ...headers },
  });

/** An RFC 4918 §16 precondition error body. */
const davError = (status: number, condition: string) =>
  xmlResponse(status, `<D:error xmlns:D="DAV:">${condition}</D:error>`);

const statusLine = (status: number) => `HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? ""}`.trim();

const quoteTag = (etag: string) => `"${etag}"`;
const httpDate = (time: number) => new Date(time).toUTCString();

/** Whether two tags match: strongly when both are strong and equal, weakly when the text is equal. */
const tagMatches = (tags: "*" | EntityTag[], etag: string, weak: boolean) =>
  tags === "*" || tags.some((tag) => tag.tag === etag && (weak || !tag.weak));

const readBody = async (request: Request, limit: number): Promise<string | null> => {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder().decode(bytes);
};

type ParsedBody =
  | { kind: "none" }
  | { kind: "xml"; root: XmlElement }
  | { kind: "bad"; status: number };

const readXmlBody = async (request: Request): Promise<ParsedBody> => {
  const text = await readBody(request, XML_LIMITS.bytes);
  if (text === null) return { kind: "bad", status: 413 };
  if (text.trim() === "") return { kind: "none" };
  try {
    return { kind: "xml", root: parseXml(text) };
  } catch {
    return { kind: "bad", status: 400 };
  }
};

/** Passes a body through, erroring it once it delivers more than `limit` bytes. */
const limitStream = (body: ReadableStream<Uint8Array> | null, limit: number) => {
  let exceeded = false;
  let total = 0;
  const limited =
    body?.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          total += chunk.length;
          if (total > limit) {
            exceeded = true;
            controller.error(new RangeError("body too large"));
            return;
          }
          controller.enqueue(chunk);
        },
      }),
    ) ?? null;
  return { body: limited, exceeded: () => exceeded };
};

/** A backend that cannot answer; the handler turns it into 503 Service Unavailable. */
class BackendUnavailable extends Error {}

const nameOf = (path: Path) => path.at(-1) ?? "";

// Live properties (RFC 4918 §15), each a function of the entry. null: not defined for it.
type LiveProperty = (entry: Entry, context: { lockDiscovery: string | null }) => string | null;

const LIVE: Record<string, LiveProperty> = {
  creationdate: (entry) => new Date(entry.created).toISOString().replace(/\.\d{3}Z$/, "Z"),
  displayname: (entry) => escapeText(nameOf(entry.path)),
  getcontentlength: (entry) => (entry.kind === "file" ? String(entry.size) : null),
  getcontenttype: (entry) =>
    entry.kind === "file"
      ? escapeText(contentTypeFor(nameOf(entry.path), entry.contentType))
      : null,
  getetag: (entry) => escapeText(quoteTag(entry.etag)),
  getlastmodified: (entry) => httpDate(entry.modified),
  resourcetype: (entry) => (entry.kind === "collection" ? "<D:collection/>" : ""),
  supportedlock: (_, { lockDiscovery }) =>
    lockDiscovery === null
      ? null
      : ["exclusive", "shared"]
          .map(
            (scope) =>
              `<D:lockentry><D:lockscope><D:${scope}/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockentry>`,
          )
          .join(""),
  lockdiscovery: (_, { lockDiscovery }) => lockDiscovery,
};
const LIVE_NAMES = Object.keys(LIVE);

const QUOTA_NAMES = new Set(["quota-available-bytes", "quota-used-bytes"]);
const quotaValue = (local: string, quota: Quota): string | null =>
  local === "quota-used-bytes"
    ? String(quota.used)
    : quota.available === null
      ? null
      : String(quota.available);

const liveElement = (local: string, value: string) =>
  value === "" ? `<D:${local}/>` : `<D:${local}>${value}</D:${local}>`;

const emptyElement = (ns: string, local: string) =>
  ns === DAV ? `<D:${local}/>` : serializeElement({ ns, local, attributes: [], children: [] });

const propstat = (status: number, props: string[]) =>
  props.length === 0
    ? ""
    : `<D:propstat><D:prop>${props.join("")}</D:prop><D:status>${statusLine(status)}</D:status></D:propstat>`;

const activeLockXml = (lock: Lock, basePath: string, now: number, withToken = true) =>
  `<D:activelock><D:locktype><D:write/></D:locktype><D:lockscope><D:${lock.scope}/></D:lockscope>` +
  `<D:depth>${lock.depth === "0" ? "0" : "infinity"}</D:depth>${lock.owner}` +
  `<D:timeout>Second-${Math.max(0, Math.ceil((lock.expires - now) / 1000))}</D:timeout>` +
  (withToken ? `<D:locktoken><D:href>${escapeText(lock.token)}</D:href></D:locktoken>` : "") +
  `<D:lockroot><D:href>${escapeText(hrefOf(basePath, lock.root, false))}</D:href></D:lockroot></D:activelock>`;

type PropfindRequest =
  | { kind: "allprop"; include: XmlElement[] }
  | { kind: "propname" }
  | { kind: "prop"; props: XmlElement[] };

const parsePropfind = (body: ParsedBody): PropfindRequest | null => {
  if (body.kind === "none") return { kind: "allprop", include: [] };
  if (body.kind !== "xml" || body.root.ns !== DAV || body.root.local !== "propfind") return null;
  const children = childElements(body.root).filter((child) => child.ns === DAV);
  if (children.some((child) => child.local === "propname")) return { kind: "propname" };
  const prop = children.find((child) => child.local === "prop");
  if (prop) return { kind: "prop", props: childElements(prop) };
  if (children.some((child) => child.local === "allprop")) {
    const include = children.find((child) => child.local === "include");
    return { kind: "allprop", include: include ? childElements(include) : [] };
  }
  return null;
};

/** What a request's If header came to, and the lock tokens it submits. */
interface IfResult {
  readonly tokens: Set<string>;
  readonly state: IfState;
}

/** The first usable value of a Timeout header: `Infinite` or `Second-n`; the lock law decides the rest. */
const parseTimeout = (header: string | null, max: number): number => {
  for (const part of header?.split(",") ?? []) {
    const value = part.trim();
    if (/^infinite$/i.test(value)) return lockTimeout("infinite", max);
    const match = /^second-(\d+)$/i.exec(value);
    if (match) return lockTimeout(Number(match[1]), max);
  }
  return lockTimeout("absent", max);
};

const depthOf = (depth: Depth | null | undefined): DepthHeader =>
  depth === undefined ? "absent" : depth === null ? "malformed" : depth;

const preconditions = (request: Request, entry: Entry | null, read: boolean) => {
  const header = (name: string) => request.headers.get(name);
  const tags = (name: string, weak: boolean): Check => {
    const value = header(name);
    if (value === null) return "unset";
    const parsed = parseEntityTags(value);
    if (parsed === null) return "fails";
    // No tag matches a missing resource, `*` included.
    if (entry === null) return "fails";
    return tagMatches(parsed, entry.etag, weak) ? "holds" : "fails";
  };
  const date = (name: string, holds: (modified: number, since: number) => boolean): Check => {
    const since = parseHttpDate(header(name));
    if (since === null || entry === null) return "unset";
    return holds(toSeconds(entry.modified), toSeconds(since)) ? "holds" : "fails";
  };
  return evaluatePreconditions({
    read,
    ifMatch: tags("if-match", false),
    ifUnmodifiedSince: date("if-unmodified-since", (modified, since) => modified <= since),
    ifNoneMatch: tags("if-none-match", true),
    ifModifiedSince: date("if-modified-since", (modified, since) => modified > since),
  });
};

const preconditionResponse = (verdict: "failed" | "not-modified", entry: Entry | null) =>
  verdict === "failed"
    ? empty(412)
    : empty(
        304,
        entry
          ? { etag: quoteTag(entry.etag), "last-modified": httpDate(entry.modified) }
          : undefined,
      );

/** Why a copy or move over the synchronous limit was refused, for the person behind the client. */
const TOO_MANY =
  "This copy or move involves more entries than this storage handles in one request. Nothing was changed. Copy or move the folder in parts.";

/** Why a name was refused, for the person behind the client. */
const NAME_REFUSED =
  "The storage behind this folder cannot keep an entry with this name. Nothing was changed. Choose another name.";

/** Why a copy or move over an entry was refused after that entry was removed. */
const NAME_REFUSED_REPLACED =
  "The storage behind this folder cannot keep an entry with one of these names. The entry this request was to replace was removed before that was known, and nothing was copied in its place; the source is unchanged. Choose another name.";

/** The explanations of the failures that the person behind the client can act on. */
const EXPLAINED: Partial<Record<StorageFailure, string>> = {
  "too-many": TOO_MANY,
  "name-refused": NAME_REFUSED,
  "name-refused-replaced": NAME_REFUSED_REPLACED,
};

const failure = (reason: StorageFailure) => {
  const text = EXPLAINED[reason];
  return text === undefined
    ? empty(failureStatus(reason))
    : new Response(text, {
        status: failureStatus(reason),
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
};

export const createWebDavHandler = (options: WebDavOptions): WebDavHandler => {
  const { basePath, storage, locks } = options;
  const now = options.now ?? Date.now;
  const maxLockTimeout = options.maxLockTimeout ?? 3600;
  const maxFileSize = options.maxFileSize ?? Number.MAX_SAFE_INTEGER;
  const methods = locks ? `${CLASS_1_METHODS}, LOCK, UNLOCK` : CLASS_1_METHODS;

  /** A storage failure as a response; a 405 names the allowed methods (RFC 9110 §15.5.6). */
  const failed = (reason: StorageFailure) => {
    const response = failure(reason);
    if (response.status === 405) response.headers.set("allow", methods);
    return response;
  };

  /** The entry at a path, or null when there is none; a backend that cannot answer ends the request with 503. */
  const stat = async (path: Path): Promise<Entry | null> => {
    const result = await storage.stat(path);
    if (!result.ok && result.failure === "unavailable") throw new BackendUnavailable();
    return result.ok ? result.value : null;
  };

  /**
   * Whether the credential may read a resource itself: its content, its dead properties and its
   * locks. A scoped key may browse the folders above its roots but read none of them.
   */
  const mayRead = (path: Path): boolean =>
    !options.authorize || options.authorize({ method: "HEAD", target: path, destination: null });

  /** Whether the credential may change a lock rooted at `root`. */
  const mayLock = (root: Path): boolean =>
    !options.authorize || options.authorize({ method: "LOCK", target: root, destination: null });

  /**
   * The DAV:lockdiscovery of a resource and, with `children`, of the resources in it, from one read
   * of the lock store: the locks covering the resource and the locks under it. Every lock that
   * covers a child is among them, so a listing costs one query however many children it has (the
   * Free plan allows 50 D1 queries per request). Without a lock store every answer is null.
   */
  const lockDiscoveriesOf = async (
    path: Path,
    children: boolean,
  ): Promise<(path: Path) => string | null> => {
    if (!locks) return () => null;
    const time = now();
    const held = await locks.covering(path, { descendants: children, now: time });
    // A lock rooted where the credential may not lock still shows, without its token.
    return (item) =>
      held
        .filter((lock) => covers(lock, item, false))
        .map((lock) => activeLockXml(lock, basePath, time, mayLock(lock.root)))
        .join("");
  };

  /**
   * Evaluates the If header; returns what it comes to and the tokens it submits, or a failure
   * response. The decision is the proven one (laws if_state_exact and lock_gate_in_order).
   */
  const evaluateIf = async (
    request: Request,
    url: URL,
    target: Path,
  ): Promise<IfResult | { response: Response }> => {
    const header = request.headers.get("if");
    const lists = header === null ? null : parseIfHeader(header);
    const tokens = new Set<string>();
    const clauses: IfClause[] = [];
    for (const list of lists ?? []) {
      let path: Path | null = target;
      if (list.resource !== null) {
        const destination = parseDestination(list.resource, url, basePath);
        path = destination?.kind === "path" ? destination.path : null;
      }
      // A tagged resource the credential may not read is never looked at: its list is false.
      if (path !== null && !mayRead(path)) path = null;
      const entry = path ? await stat(path) : null;
      const held =
        path && locks ? await locks.covering(path, { descendants: false, now: now() }) : [];
      const conditions = list.conditions.map((condition) => {
        // A token anywhere in the header is submitted, under Not too (RFC 4918 §10.4.1).
        if (condition.kind === "token") tokens.add(condition.value);
        const holds =
          condition.kind === "token"
            ? held.some((lock) => lock.token === condition.value)
            : // Strong comparison (RFC 4918 §10.4.4): a weak tag, `W/` and all, matches nothing.
              entry !== null && condition.value === quoteTag(entry.etag);
        return { negated: condition.not, holds };
      });
      clauses.push({ resolved: path !== null, conditions });
    }
    const state = ifState(header !== null, lists !== null, clauses);
    const gate = lockGate(state, false);
    if (gate === "bad-header") return { response: empty(400) };
    if (gate === "unmet") return { response: empty(412) };
    return { tokens, state };
  };

  /**
   * 423 unless every lock on the given paths is one whose token the request submitted; otherwise
   * the locks that cover them.
   */
  const checkLocks = async (
    checks: readonly LockCheck[],
    { tokens, state }: IfResult,
  ): Promise<{ response: Response } | { held: Lock[] }> => {
    const held: Lock[] = [];
    if (!locks) return { held };
    for (const { path, descendants } of checks) {
      const covering = await locks.covering(path, { descendants, now: now() });
      const blocking = covering.find((lock) => !tokens.has(lock.token));
      if (lockGate(state, blocking !== undefined) === "locked" && blocking) {
        return {
          response: davError(
            423,
            `<D:lock-token-submitted><D:href>${escapeText(hrefOf(basePath, blocking.root, false))}</D:href></D:lock-token-submitted>`,
          ),
        };
      }
      held.push(...covering);
    }
    return { held };
  };

  /**
   * What a write holds from its check of the locks to its end: the locks that covered what it
   * changes, and the release of the guard that keeps a lock from being granted in between.
   */
  interface Guarded {
    readonly held: readonly Lock[];
    readonly release: () => Promise<void>;
  }

  /**
   * Checks the locks on the given paths (423 unless the request submitted every token). When locks
   * cover them, also guards the paths until `release`, so no further lock is granted between the
   * check and the write that follows (formal/webdav, finding F1): the lock store and the storage
   * backend share no transaction, and the guard is what makes the check and the write one step to
   * everybody who asks for a lock.
   *
   * When no lock covers the paths nothing is written, which keeps the common request free of lock
   * rows (D1's Free plan counts every row written). What remains open is a first lock on those
   * paths granted between the read of the locks and the write; it is not stopped, and the write
   * lands under it. A request that saw a lock never has that window: a shared lock granted beside
   * the one it submitted is refused until the request ends.
   */
  const guardLocks = async (
    checks: readonly LockCheck[],
    ifResult: IfResult,
  ): Promise<{ response: Response } | Guarded> => {
    if (!locks) return { held: [], release: () => Promise.resolve() };
    // A lock granted between the check and the guard sends the request round once more, to name
    // the lock that blocks it; a lock that is gone by then lets it through.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const checked = await checkLocks(checks, ifResult);
      if ("response" in checked) return checked;
      if (checked.held.length === 0) return { held: [], release: () => Promise.resolve() };
      // The locks just read were let through; the guard refuses only a lock granted since.
      const seen = new Set([...ifResult.tokens, ...checked.held.map((held) => held.token)]);
      const guard = await locks.guard(checks, seen, now());
      if (guard) {
        return { held: checked.held, release: () => guard.release().catch(() => undefined) };
      }
    }
    const first = checks[0]?.path ?? [];
    return {
      response: davError(
        423,
        `<D:lock-token-submitted><D:href>${escapeText(hrefOf(basePath, first, false))}</D:href></D:lock-token-submitted>`,
      ),
    };
  };

  /** Removes the seen locks whose root lies at or under `path`. */
  const dropLocksUnder = async (held: readonly Lock[], path: Path) => {
    const tokens = [
      ...new Set(held.filter((lock) => isWithin(lock.root, path)).map((lock) => lock.token)),
    ];
    if (tokens.length > 0) await locks?.removeMany(tokens);
  };

  // --- Methods -------------------------------------------------------------------------------

  const answerOptions = () =>
    empty(200, {
      dav: locks ? "1, 2" : "1",
      allow: methods,
      "ms-author-via": "DAV",
    });

  const get = async (request: Request, url: URL, path: Path, head: boolean) => {
    const entry = await stat(path);
    if (!entry) return empty(404);
    // An If header that is false fails every method, reads included (RFC 4918 §10.4.1).
    const ifResult = await evaluateIf(request, url, path);
    if ("response" in ifResult) return ifResult.response;
    if (entry.kind === "collection") return empty(405, { allow: methods });
    // What the browser does with a file is not the stored content's to decide: it may not guess a
    // type of its own, and a type that can run script on this origin is downloaded, never shown.
    const contentType = contentTypeFor(nameOf(path), entry.contentType);
    const hardening: Record<string, string> = {
      "x-content-type-options": "nosniff",
      ...(runsInBrowser(contentType) ? { "content-disposition": "attachment" } : {}),
    };
    const verdict = preconditions(request, entry, true);
    if (verdict !== "pass") {
      const answer = preconditionResponse(verdict, entry);
      for (const [name, value] of Object.entries(hardening)) answer.headers.set(name, value);
      return answer;
    }

    const headers: Record<string, string> = {
      etag: quoteTag(entry.etag),
      "last-modified": httpDate(entry.modified),
      "content-type": contentType,
      "accept-ranges": "bytes",
      ...hardening,
    };
    let range = parseRange(request.headers.get("range"));
    const ifRange = request.headers.get("if-range");
    if (range && ifRange !== null) {
      const tags =
        ifRange.trim().startsWith('"') || ifRange.trim().startsWith("W/")
          ? parseEntityTags(ifRange)
          : null;
      const listed = Array.isArray(tags) ? tags : [];
      const valid = ifRangeValid({
        tagged: tags !== null,
        wildcard: tags === "*",
        single: listed.length === 1,
        weak: listed[0]?.weak === true,
        tagEqual: listed[0]?.tag === entry.etag,
        dateEqual: parseHttpDate(ifRange) === toSeconds(entry.modified) * 1000,
      });
      if (!valid) range = null;
    }
    let status = 200;
    let byteRange: { start: number; stop: number } | undefined;
    if (range) {
      const resolved = resolveRange(range, entry.size);
      if (resolved === "unsatisfiable") {
        return empty(416, {
          "content-range": `bytes */${entry.size}`,
          etag: headers.etag ?? "",
          ...hardening,
        });
      }
      byteRange = resolved;
      status = 206;
      headers["content-range"] = `bytes ${resolved.start}-${resolved.stop - 1}/${entry.size}`;
    }
    headers["content-length"] = String(byteRange ? byteRange.stop - byteRange.start : entry.size);
    if (head) return empty(status, headers);
    const read = await storage.read(path, byteRange);
    if (!read.ok) return failed(read.failure);
    return new Response(read.value.body, { status, headers });
  };

  const put = async (request: Request, url: URL, path: Path) => {
    if (path.length === 0) return empty(405, { allow: methods });
    if (request.headers.has("content-range")) return empty(400);
    const lengthHeader = request.headers.get("content-length");
    const size = lengthHeader === null ? undefined : Number(lengthHeader);
    if (size !== undefined && (!Number.isSafeInteger(size) || size < 0)) return empty(400);
    if (size !== undefined && size > maxFileSize) return empty(413);
    const entry = await stat(path);
    const verdict = preconditions(request, entry, false);
    if (verdict !== "pass") return preconditionResponse(verdict, entry);
    const ifResult = await evaluateIf(request, url, path);
    if ("response" in ifResult) return ifResult.response;
    const guarded = await guardLocks(
      [
        { path, descendants: false },
        ...(entry ? [] : [{ path: parentOf(path), descendants: false }]),
      ],
      ifResult,
    );
    if ("response" in guarded) return guarded.response;
    try {
      return await putGuarded(request, path, entry, size);
    } finally {
      await guarded.release();
    }
  };

  const putGuarded = async (
    request: Request,
    path: Path,
    entry: Entry | null,
    size: number | undefined,
  ) => {
    if (entry?.kind === "collection") return empty(405, { allow: methods });
    const limited = limitStream(request.body, maxFileSize);
    // If-None-Match: * was true when the entry was read; the store decides it again when it commits,
    // so a file another client created in between is not replaced.
    const createOnly = request.headers.get("if-none-match")?.trim() === "*";
    // Likewise If-Match: it held for the file read above, so the store replaces only that version.
    // A request that meets it with a newer version, `*` included, is refused and may be retried.
    const expected = request.headers.has("if-match") && entry ? entry.etag : undefined;
    const written = await storage.write(path, limited.body, {
      size,
      contentType: request.headers.get("content-type"),
      ...(createOnly ? { ifAbsent: true } : {}),
      ...(expected === undefined ? {} : { ifMatch: expected }),
    });
    if (limited.exceeded()) return empty(413);
    if (!written.ok)
      return createOnly && written.failure === "exists" ? empty(412) : failed(written.failure);
    return empty(written.value.created ? 201 : 204, {
      etag: quoteTag(written.value.entry.etag),
      "last-modified": httpDate(written.value.entry.modified),
    });
  };

  const mkcol = async (request: Request, url: URL, path: Path) => {
    const body = await readBody(request, 1);
    if (body === null || body !== "") return empty(415);
    const ifResult = await evaluateIf(request, url, path);
    if ("response" in ifResult) return ifResult.response;
    const guarded = await guardLocks(
      [
        { path, descendants: false },
        { path: parentOf(path), descendants: false },
      ],
      ifResult,
    );
    if ("response" in guarded) return guarded.response;
    try {
      const created = await storage.createCollection(path);
      if (!created.ok) return failed(created.failure);
      return empty(201);
    } finally {
      await guarded.release();
    }
  };

  const remove = async (request: Request, url: URL, path: Path) => {
    const depth = parseDepth(request.headers.get("depth"));
    const entry = await stat(path);
    if (!entry) return empty(404);
    if (entry.kind === "collection" && depth !== undefined && depth !== "infinity")
      return empty(400);
    const verdict = preconditions(request, entry, false);
    if (verdict !== "pass") return preconditionResponse(verdict, entry);
    const ifResult = await evaluateIf(request, url, path);
    if ("response" in ifResult) return ifResult.response;
    const guarded = await guardLocks(
      path.length > 0
        ? [
            { path, descendants: true },
            { path: parentOf(path), descendants: false },
          ]
        : [],
      ifResult,
    );
    if ("response" in guarded) return guarded.response;
    try {
      const removed = await storage.remove(path);
      if (!removed.ok) return failed(removed.failure);
      // Only the locks this request saw go with the tree: a lock granted after the check is not
      // ours to delete, and the guard kept one from being granted under it (formal/webdav F3).
      await dropLocksUnder(guarded.held, path);
      return empty(204);
    } finally {
      await guarded.release();
    }
  };

  const transfer = async (request: Request, url: URL, path: Path, move: boolean) => {
    const destination = parseDestination(request.headers.get("destination"), url, basePath);
    if (!destination || destination.kind === "invalid") return empty(400);
    if (destination.kind === "foreign") return empty(502);
    const overwrite = parseOverwrite(request.headers.get("overwrite"));
    const depth = parseDepth(request.headers.get("depth"));
    const gate = transferGate(overwrite !== null, depthOf(depth), move);
    if (gate === "refused") return empty(400);
    const to = destination.path;
    if (
      options.authorize &&
      !options.authorize({ method: request.method, target: path, destination: to })
    ) {
      return empty(403);
    }
    const entry = await stat(path);
    if (!entry) return empty(404);
    const verdict = preconditions(request, entry, false);
    if (verdict !== "pass") return preconditionResponse(verdict, entry);
    const ifResult = await evaluateIf(request, url, path);
    if ("response" in ifResult) return ifResult.response;
    const checks = [
      { path: to, descendants: true },
      { path: parentOf(to), descendants: false },
    ];
    if (move)
      checks.unshift({ path, descendants: true }, { path: parentOf(path), descendants: false });
    const guarded =
      pathKey(path) !== pathKey(to) && !isWithin(to, path)
        ? await guardLocks(to.length === 0 ? [] : checks, ifResult)
        : await guardLocks([], ifResult);
    if ("response" in guarded) return guarded.response;
    try {
      const result = move
        ? await storage.move(path, to, { overwrite: overwrite === true })
        : await storage.copy(path, to, {
            overwrite: overwrite === true,
            shallow: gate === "shallow",
          });
      if (!result.ok) {
        const status = transferFailureStatus(result.failure);
        return status === failureStatus(result.failure) ? failed(result.failure) : empty(status);
      }
      // The locks under a replaced destination go with what they locked (formal/webdav F4), and a
      // moved source's go with the source (F3); only the locks this request saw, as for DELETE.
      if (result.value.replaced) await dropLocksUnder(guarded.held, to);
      if (move) await dropLocksUnder(guarded.held, path);
      return empty(result.value.replaced ? 204 : 201);
    } finally {
      await guarded.release();
    }
  };

  const propfind = async (request: Request, url: URL, path: Path) => {
    const parsedDepth = parseDepth(request.headers.get("depth"));
    if (parsedDepth === null) return empty(400);
    const depth = parsedDepth ?? "infinity";
    const body = await readXmlBody(request);
    if (body.kind === "bad") return empty(body.status);
    const query = parsePropfind(body);
    if (!query) return empty(400);
    const entry = await stat(path);
    if (!entry) return empty(404);
    const ifResult = await evaluateIf(request, url, path);
    if ("response" in ifResult) return ifResult.response;
    if (depth === "infinity" && entry.kind === "collection") {
      return davError(403, "<D:propfind-finite-depth/>");
    }
    const entries: Entry[] = [entry];
    if (depth === "1" && entry.kind === "collection") {
      const children = await storage.list(path);
      if (!children.ok) return failed(children.failure);
      entries.push(...children.value);
    }
    // No dead property lives in the DAV: namespace (PROPPATCH refuses it), so a request that names
    // only DAV: properties, quota and unknown ones included, needs no read of dead properties. Nor
    // does an entry whose properties this key may not see.
    const deadPaths = entries.map((e) => e.path).filter((p) => mayRead(p));
    const queryKind =
      query.kind !== "prop"
        ? query.kind
        : query.props.every((prop) => prop.ns === DAV)
          ? "prop-dav"
          : "prop-other";
    const deadResult = readsDeadProperties(deadPaths.length > 0, queryKind)
      ? await storage.properties(deadPaths)
      : null;
    // Dead properties that cannot be read fail the request: a 207 without them would tell the
    // client the entries have none, and allprop or propname cannot name what is missing to give it
    // a status of its own in a propstat.
    if (deadResult && !deadResult.ok) return failed(deadResult.failure);
    const dead: Record<string, readonly DeadProperty[]> = deadResult?.value ?? {};

    const responses: string[] = [];
    const lockDiscoveryOf = await lockDiscoveriesOf(path, entries.length > 1);
    // RFC 4331 quota, computed once per request and only when asked for: allprop leaves it out.
    const quotas = new Map<string, StorageResult<Quota> | null>();
    for (const item of entries) {
      // Above a scoped key's roots a folder shows only what leads to them: no locks, no properties.
      const readable = mayRead(item.path);
      const lockDiscovery = readable ? lockDiscoveryOf(item.path) : locks ? "" : null;
      const context = { lockDiscovery };
      const deadProps =
        readable && Object.hasOwn(dead, pathKey(item.path)) ? (dead[pathKey(item.path)] ?? []) : [];
      const found: string[] = [];
      const missing: string[] = [];
      if (query.kind === "propname") {
        for (const local of LIVE_NAMES) {
          if (LIVE[local]?.(item, context) !== null) found.push(`<D:${local}/>`);
        }
        for (const property of deadProps) {
          const { ns, local } = parseClark(property.name);
          found.push(emptyElement(ns, local));
        }
      } else if (query.kind === "allprop") {
        for (const local of LIVE_NAMES) {
          const value = LIVE[local]?.(item, context) ?? null;
          if (value !== null) found.push(liveElement(local, value));
        }
        for (const property of deadProps) found.push(property.xml);
        // DAV:include names properties that allprop leaves out, such as the quota (RFC 4918 §9.1).
        for (const prop of query.include) {
          if (prop.ns !== DAV || !QUOTA_NAMES.has(prop.local) || item.kind !== "collection")
            continue;
          const scope = item.path[0] ?? "";
          if (!quotas.has(scope))
            quotas.set(scope, storage.quota ? await storage.quota(item.path) : null);
          const quota = quotas.get(scope);
          const value = quota?.ok ? quotaValue(prop.local, quota.value) : null;
          if (value !== null) found.push(liveElement(prop.local, value));
        }
      } else {
        for (const prop of query.props) {
          const dav = prop.ns === DAV;
          const quotaName = QUOTA_NAMES.has(prop.local);
          const collection = item.kind === "collection";
          let quota: string | null = null;
          if (dav && quotaName && collection) {
            // One answer per top-level collection: each Mount has its own backend.
            const scope = item.path[0] ?? "";
            if (!quotas.has(scope))
              quotas.set(scope, storage.quota ? await storage.quota(item.path) : null);
            const known = quotas.get(scope);
            quota = known?.ok ? quotaValue(prop.local, known.value) : null;
          }
          const live = Object.hasOwn(LIVE, prop.local) ? LIVE[prop.local] : undefined;
          const liveValue = dav && live ? live(item, context) : null;
          const property = deadProps.find((p) => p.name === clark(prop.ns, prop.local));
          const source = propertySource({
            dav,
            quotaName,
            collection,
            quotaValue: quota !== null,
            liveValue: liveValue !== null,
            deadPresent: property !== undefined,
          });
          if (source === "quota" && quota !== null) found.push(liveElement(prop.local, quota));
          else if (source === "live" && liveValue !== null)
            found.push(liveElement(prop.local, liveValue));
          else if (source === "dead" && property) found.push(property.xml);
          else missing.push(emptyElement(prop.ns, prop.local));
        }
      }
      responses.push(
        `<D:response><D:href>${escapeText(hrefOf(basePath, item.path, item.kind === "collection"))}</D:href>` +
          `${propstat(200, found)}${propstat(404, missing)}</D:response>`,
      );
    }
    return xmlResponse(207, `<D:multistatus xmlns:D="DAV:">${responses.join("")}</D:multistatus>`);
  };

  const proppatch = async (request: Request, url: URL, path: Path) => {
    const body = await readXmlBody(request);
    if (body.kind === "bad") return empty(body.status);
    if (body.kind !== "xml" || body.root.ns !== DAV || body.root.local !== "propertyupdate")
      return empty(400);
    const entry = await stat(path);
    if (!entry) return empty(404);
    const ifResult = await evaluateIf(request, url, path);
    if ("response" in ifResult) return ifResult.response;
    const guarded = await guardLocks([{ path, descendants: false }], ifResult);
    if ("response" in guarded) return guarded.response;
    try {
      return await patchGuarded(body.root, path, entry);
    } finally {
      await guarded.release();
    }
  };

  const patchGuarded = async (root: XmlElement, path: Path, entry: Entry) => {
    // Instructions apply in document order; the last one for a name wins.
    const updates = new Map<string, { element: XmlElement; set: boolean }>();
    for (const instruction of childElements(root)) {
      if (instruction.ns !== DAV || (instruction.local !== "set" && instruction.local !== "remove"))
        continue;
      const prop = findChild(instruction, DAV, "prop");
      if (!prop) return empty(400);
      for (const element of childElements(prop)) {
        updates.set(clark(element.ns, element.local), {
          element,
          set: instruction.local === "set",
        });
      }
    }
    const protectedNames = [...updates.values()].filter(({ element }) => element.ns === DAV);
    const results: string[] = [];
    if (protectedNames.length > 0) {
      const forbidden = protectedNames.map(({ element }) =>
        emptyElement(element.ns, element.local),
      );
      const dependent = [...updates.values()]
        .filter(({ element }) => element.ns !== DAV)
        .map(({ element }) => emptyElement(element.ns, element.local));
      results.push(propstat(403, forbidden), propstat(424, dependent));
    } else {
      const set: DeadProperty[] = [];
      const removed: string[] = [];
      for (const [name, { element, set: isSet }] of updates) {
        if (isSet) set.push({ name, xml: serializeElement(element) });
        else removed.push(name);
      }
      const patched = await storage.patchProperties(path, set, removed);
      if (!patched.ok) return failed(patched.failure);
      results.push(
        propstat(
          200,
          [...updates.values()].map(({ element }) => emptyElement(element.ns, element.local)),
        ),
      );
    }
    return xmlResponse(
      207,
      `<D:multistatus xmlns:D="DAV:"><D:response><D:href>${escapeText(
        hrefOf(basePath, path, entry.kind === "collection"),
      )}</D:href>${results.join("")}</D:response></D:multistatus>`,
    );
  };

  const lock = async (request: Request, url: URL, path: Path, store: LockStore) => {
    const body = await readXmlBody(request);
    if (body.kind === "bad") return empty(body.status);
    const timeout = parseTimeout(request.headers.get("timeout"), maxLockTimeout);
    const time = now();

    if (body.kind === "none") {
      // A refresh: the If header names the lock.
      const header = request.headers.get("if");
      const lists = header === null ? null : parseIfHeader(header);
      const token = lists
        ?.flatMap((list) => list.conditions)
        .find((c) => c.kind === "token" && !c.not)?.value;
      if (!token) return empty(400);
      const held = await store.covering(path, { descendants: false, now: time });
      const named = held.find((l) => l.token === token);
      // A lock rooted where the credential may not lock, such as above a key's roots, stays as it is.
      if (!named || !mayLock(named.root)) return empty(412);
      const refreshed = await store.refresh(token, timeout, time + timeout * 1000, time);
      if (!refreshed) return empty(412);
      return xmlResponse(
        200,
        `<D:prop xmlns:D="DAV:"><D:lockdiscovery>${activeLockXml(refreshed, basePath, time)}</D:lockdiscovery></D:prop>`,
      );
    }

    const info = body.root;
    if (info.ns !== DAV || info.local !== "lockinfo") return empty(400);
    const scopeElement = findChild(info, DAV, "lockscope");
    const scopeChild = scopeElement ? childElements(scopeElement)[0] : undefined;
    const scope: LockScope | null =
      scopeChild?.ns === DAV && (scopeChild.local === "exclusive" || scopeChild.local === "shared")
        ? scopeChild.local
        : null;
    const typeElement = findChild(info, DAV, "locktype");
    const typeChild = typeElement ? childElements(typeElement)[0] : undefined;
    if (!scope || typeChild?.ns !== DAV || typeChild.local !== "write") return empty(400);
    const depthHeader = parseDepth(request.headers.get("depth"));
    if (depthHeader === null || depthHeader === "1") return empty(400);
    const depth = depthHeader === "0" ? "0" : "infinity";
    const ownerElement = findChild(info, DAV, "owner");
    const owner = ownerElement
      ? `<D:owner>${ownerElement.children
          .map((child) => (isElement(child) ? serializeElement(child) : escapeText(child)))
          .join("")}</D:owner>`
      : "";

    const ifResult = await evaluateIf(request, url, path);
    if ("response" in ifResult) return ifResult.response;
    const existing = await store.covering(path, { descendants: depth === "infinity", now: time });
    if (existing.some((held) => conflicts(held, scope))) {
      return davError(423, "<D:no-conflicting-lock/>");
    }
    let status = 200;
    const entry = await stat(path);
    if (!entry) {
      // Locking an unmapped URL creates an empty resource (RFC 4918 §7.3).
      if (path.length === 0) return empty(409);
      const guarded = await guardLocks([{ path: parentOf(path), descendants: false }], ifResult);
      if ("response" in guarded) return guarded.response;
      const created = await storage
        .write(path, null, { size: 0, contentType: null, ifAbsent: true })
        .finally(() => guarded.release());
      // Another client created the resource meanwhile: lock it as it now is, with its own locks checked.
      if (!created.ok && created.failure !== "exists") return failed(created.failure);
      if (created.ok) status = 201;
    }
    const granted: Lock = {
      token: `urn:uuid:${crypto.randomUUID()}`,
      root: path,
      depth,
      scope,
      owner,
      timeout,
      expires: time + timeout * 1000,
    };
    if (!(await store.create(granted, time))) return davError(423, "<D:no-conflicting-lock/>");
    return xmlResponse(
      status,
      `<D:prop xmlns:D="DAV:"><D:lockdiscovery>${activeLockXml(granted, basePath, time)}</D:lockdiscovery></D:prop>`,
      { "lock-token": `<${granted.token}>` },
    );
  };

  const unlock = async (request: Request, path: Path, store: LockStore) => {
    const header = request.headers.get("lock-token")?.trim();
    const token = header?.startsWith("<") && header.endsWith(">") ? header.slice(1, -1) : null;
    if (!token) return empty(400);
    const held = await store.covering(path, { descendants: false, now: now() });
    const named = held.find((l) => l.token === token);
    const decision = decideUnlock(named !== undefined, named !== undefined && mayLock(named.root));
    if (decision === "not-here") return davError(409, "<D:lock-token-matches-request-uri/>");
    if (decision === "not-yours") return empty(403);
    await store.remove(token);
    return empty(204);
  };

  return async (request) => {
    try {
      return await dispatch(request);
    } catch (error) {
      if (error instanceof BackendUnavailable) return empty(503);
      throw error;
    }
  };

  async function dispatch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = parseDavPath(url.pathname, basePath);
    if (!path)
      return empty(
        url.pathname === basePath || url.pathname.startsWith(`${basePath}/`) ? 400 : 404,
      );
    const method = request.method.toUpperCase();
    if (
      options.authorize &&
      method !== "COPY" &&
      method !== "MOVE" &&
      !options.authorize({ method, target: path, destination: null })
    ) {
      return empty(403);
    }
    switch (method) {
      case "OPTIONS":
        return answerOptions();
      case "GET":
        return get(request, url, path, false);
      case "HEAD":
        return get(request, url, path, true);
      case "PUT":
        return put(request, url, path);
      case "MKCOL":
        return mkcol(request, url, path);
      case "DELETE":
        return remove(request, url, path);
      case "COPY":
        return transfer(request, url, path, false);
      case "MOVE":
        return transfer(request, url, path, true);
      case "PROPFIND":
        return propfind(request, url, path);
      case "PROPPATCH":
        return proppatch(request, url, path);
      case "LOCK":
        return locks ? lock(request, url, path, locks) : empty(405, { allow: methods });
      case "UNLOCK":
        return locks ? unlock(request, path, locks) : empty(405, { allow: methods });
      default:
        return empty(405, { allow: methods });
    }
  }
};
