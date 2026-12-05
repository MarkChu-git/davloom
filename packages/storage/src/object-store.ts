import {
  fail,
  failureOf,
  isWithin,
  ok,
  parentOf,
  pathKey,
  type ByteRange,
  type DeadProperty,
  type Entry,
  type Path,
  type PropertyStore,
  type StorageBackend,
  type StorageFailure,
  type StorageResult,
} from "@davloom/core";
import {
  decideCopy,
  decideMkcol,
  confirmRefusedRead,
  copyRefusal,
  decideMove,
  decideRemove,
  decideWrite,
  isValidName,
  isValidPath,
  refusedPage,
  resumeMove,
  withinLimit,
  type Node,
  type RefusedListing,
} from "@davloom/laws";

// One adapter for object stores such as S3-compatible storage and R2 (Decision 6 of
// add-phase-1-core). A driver supplies a few calls by key, and the adapter presents them as a tree:
//
// - The file at a path is the key `<prefix><names joined by "/">`, the marker of the collection
//   at a path is that key followed by `/`, and the root is the prefix itself, with no marker.
// - Every part of a key that ends at a `/` is a collection, with a marker or without one, so the
//   objects that other tools put in the bucket appear as a tree.
// - A key whose parts are not valid names forms no path and is hidden, and a file whose key is a
//   collection's key without its `/` is hidden by the collection. Removing, copying or moving a
//   collection that holds hidden objects fails with "hidden-objects" and changes nothing.
//
// The adapter gathers its facts with head requests and listings and decides with the proven
// decisions of @davloom/laws, as every adapter does. Nothing that spans two keys is atomic in an
// object store: a move copies everything and only then removes the source, so a failure part-way
// leaves entries in both places but never in neither. Dead properties live in a Property Store,
// since an object store keeps none for collections and cannot change an object's metadata.

/** S3's largest single upload, 5 GiB, less 5 MiB of headroom (Decision 4). */
export const MAX_UPLOAD_BYTES = 5 * 1024 ** 3 - 5 * 1024 ** 2;

/** Keys per batch delete, the most S3 and R2 take in one request. */
export const DELETE_BATCH = 1000;

/**
 * The metadata entry that keeps a file's creation time, in milliseconds as decimal text. It is
 * stored in the bucket, so the name is part of the format: a test pins its text.
 */
export const CREATED_METADATA = "davloom-created";

/** Copies in flight at once while copying or moving a collection. */
const PARALLEL_COPIES = 8;

/** Object stores keep no times or tags for collections; every collection reports these. */
export const COLLECTION_ETAG = "collection";

export interface ObjectInfo {
  readonly key: string;
  /** The object's whole size, also when it was read by range. */
  readonly size: number;
  /** The store's ETag, without quotes. */
  readonly etag: string;
  /** Milliseconds since the epoch. */
  readonly modified: number;
  /** The creation time the adapter stored with the object; heads and reads only. */
  readonly created?: number | undefined;
  /** Heads and reads only. */
  readonly contentType?: string | null | undefined;
}

export interface ObjectRead {
  readonly info: ObjectInfo;
  /** The object's bytes, or the range's. */
  readonly body: ReadableStream<Uint8Array>;
}

export interface ListPage {
  readonly objects: readonly ObjectInfo[];
  /** For a one-level listing: each common prefix, ending at `/`. */
  readonly prefixes: readonly string[];
  /** Where the next page starts, or null after the last. */
  readonly cursor: string | null;
}

export interface ListOptions {
  /** Every key under the prefix, rather than one level with `/` as the delimiter. */
  readonly recursive: boolean;
  readonly cursor?: string | null | undefined;
  /** The most keys and common prefixes the page holds. */
  readonly limit?: number | undefined;
}

export interface PutOptions {
  /** The body's length when it is known; the driver may then stream it in one request. */
  readonly length?: number | undefined;
  readonly contentType?: string | null | undefined;
  /** The creation time to keep with the object. */
  readonly created: number;
  /** Store only if no object has the key: fail with `exists` otherwise (S3's If-None-Match: *). */
  readonly ifNoneMatch?: boolean | undefined;
  /**
   * Store only if the object at the key has this ETag (S3's If-Match): fail with
   * `precondition-failed` otherwise, a missing object included.
   */
  readonly ifMatch?: string | undefined;
}

/**
 * The calls an object store supplies. Each returns a result instead of throwing, with the store's
 * own errors already turned into Port failures. A store that refuses a key for good, as a store
 * that keeps objects as files refuses some, fails the call with `name-refused`: for a head, a
 * read or a listing, the adapter takes that as no object, since none can have the key.
 */
export interface ObjectStoreDriver {
  /** The object at `key`, or null when there is none. */
  head(key: string): Promise<StorageResult<ObjectInfo | null>>;
  /** The object at `key`, whole or the bytes of a non-empty range, or null when there is none. */
  get(key: string, range?: ByteRange): Promise<StorageResult<ObjectRead | null>>;
  /** Stores an object, replacing any at `key`. A body that fails leaves the old object. */
  put(
    key: string,
    body: ReadableStream<Uint8Array> | null,
    options: PutOptions,
  ): Promise<StorageResult<{ readonly etag: string }>>;
  /** One page of the keys under `prefix`, in the store's order of keys. */
  list(prefix: string, options: ListOptions): Promise<StorageResult<ListPage>>;
  /** Deletes up to DELETE_BATCH keys; keys that do not exist are not an error. */
  delete(keys: readonly string[]): Promise<StorageResult<null>>;
  /** Copies an object with its metadata; false when the source does not exist. */
  copy(from: string, to: string): Promise<StorageResult<boolean>>;
}

export interface ObjectStoreOptions {
  readonly driver: ObjectStoreDriver;
  /** The key prefix of the backend: empty, or ending at `/`. */
  readonly prefix: string;
  readonly properties: PropertyStore;
  readonly now?: () => number;
  /** The largest file; MAX_UPLOAD_BYTES unless a test asks for less. */
  readonly maxFileSize?: number;
  /**
   * The most objects one copy or move may touch (PRD §5): 400 for R2 and about 40 for S3 on
   * Workers, whose requests count toward an invocation's subrequests. Absent for no limit.
   */
  readonly maxEntries?: number;
}

// A move of a collection records its destination, and the objects it copied, before it moves the
// source's properties and removes the source, and drops the record once the source is gone. A move
// that stopped part-way leaves the record beside a source that is partly gone and a destination
// that holds everything. A client's retry of that move, with Overwrite: T as clients send by
// default, must not replace the destination, which holds what was already removed from the source:
// it finds the record and resumes instead (resumeMove, PRD §5 recovery of multi-object operations).
//
// Between the stop and the retry the destination is the client's: it may edit a file, delete one,
// or delete the whole collection and make another. A resume therefore copies nothing that the stopped
// move copied, since the destination's version is the newer, and it resumes only into the very
// collection the move wrote: the destination carries a second record naming the source, which every
// removal or creation of a collection there drops. Only what the source holds that the record does
// not name, or names with another etag, is copied, and a copy never replaces an object the
// destination holds: the resume refuses instead, with nothing changed.
//
// Both records live in the Property Store under a path that begins with `..`, which no entry's path
// does, so no client can read or set them and no copy or move of the tree carries them along.

const JOURNAL = "{urn:davloom:internal}move-to";
const LANDING = "{urn:davloom:internal}move-from";

/** Where the record of a move of the collection at `from` lives. */
const journalPath = (from: Path): Path => ["..", "davloom-moves", ...from];

/** Where the record of a stopped move to the collection at `to` lives. */
const landingPath = (to: Path): Path => ["..", "davloom-moves-in", ...to];

const escapeXml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const unescapeXml = (text: string) =>
  text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

/** Objects by their key below the source's marker, with the source's etag. */
type Etags = ReadonlyMap<string, string>;
type EtagPairs = readonly (readonly [string, string])[];

/**
 * The record of a move of a collection to `to`: the objects it copied, and the ones a resume was
 * about to copy, recorded before it did so. A store may give a copy another etag than its source
 * (a multipart upload's differs from a copy of it), so an object at the destination that a resume
 * attempted is its own, whatever its etag, if the source is as it was.
 */
const journalOf = (to: Path, copied: EtagPairs, attempted: EtagPairs = []): DeadProperty => ({
  name: JOURNAL,
  xml: `<move-to xmlns="urn:davloom:internal">${escapeXml(JSON.stringify({ to: pathKey(to), copied, attempted }))}</move-to>`,
});

/** The record at the destination of a move from `from`. */
const landingOf = (from: Path): DeadProperty => ({
  name: LANDING,
  xml: `<move-from xmlns="urn:davloom:internal">${escapeXml(pathKey(from))}</move-from>`,
});

const readPairs = (value: unknown): Etags | null => {
  if (!Array.isArray(value)) return null;
  const pairs: [string, string][] = [];
  for (const pair of value as unknown[]) {
    if (!Array.isArray(pair) || typeof pair[0] !== "string" || typeof pair[1] !== "string") {
      return null;
    }
    pairs.push([pair[0], pair[1]]);
  }
  return new Map(pairs);
};

/** What a stopped move recorded, or null for no record or one that is not this format. */
const readJournal = (
  xml: string | undefined,
): { to: string; copied: Etags; attempted: Etags } | null => {
  const text = /^<move-to xmlns="urn:davloom:internal">([^<]*)<\/move-to>$/.exec(xml ?? "")?.[1];
  if (text === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(unescapeXml(text));
    if (typeof parsed !== "object" || parsed === null) return null;
    const { to, copied, attempted } = parsed as {
      to?: unknown;
      copied?: unknown;
      attempted?: unknown;
    };
    const done = readPairs(copied);
    const tried = attempted === undefined ? new Map<string, string>() : readPairs(attempted);
    if (typeof to !== "string" || done === null || tried === null) return null;
    return { to, copied: done, attempted: tried };
  } catch {
    return null;
  }
};

// --- Keys --------------------------------------------------------------------------------------

/** The next chunk with bytes in it, or null at the end. */
const nextChunk = async (reader: {
  read(): Promise<{ done: boolean; value?: Uint8Array | undefined }>;
}) => {
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done || chunk.value === undefined) return null;
    if (chunk.value.length > 0) return chunk.value;
  }
};

/** The key of the file at `path`. */
export const fileKey = (prefix: string, path: Path): string => `${prefix}${path.join("/")}`;

/** The key of the marker of the collection at `path`; for the root, the prefix itself. */
export const markerKey = (prefix: string, path: Path): string =>
  path.length === 0 ? prefix : `${prefix}${path.join("/")}/`;

export interface KeyPath {
  readonly path: Path;
  readonly kind: "file" | "collection";
}

/**
 * The path a key under `prefix` forms, or null when it forms none: when it lies outside the
 * prefix, is the root's own key, or has a part that is not a valid name.
 */
export const pathOfKey = (prefix: string, key: string): KeyPath | null => {
  if (!key.startsWith(prefix) || key === prefix) return null;
  const rest = key.slice(prefix.length);
  const marker = rest.endsWith("/");
  const path = (marker ? rest.slice(0, -1) : rest).split("/");
  if (!path.every((name) => isValidName(name)) || !isValidPath(path)) return null;
  return { path, kind: marker ? "collection" : "file" };
};

const byName = (a: Entry, b: Entry) => {
  const x = a.path.at(-1) ?? "";
  const y = b.path.at(-1) ?? "";
  return x < y ? -1 : x > y ? 1 : 0;
};

const collectionEntry = (path: Path): Entry => ({
  path,
  kind: "collection",
  size: 0,
  etag: COLLECTION_ETAG,
  modified: 0,
  created: 0,
  contentType: null,
});

const fileEntry = (path: Path, info: ObjectInfo): Entry => ({
  path,
  kind: "file",
  size: info.size,
  etag: info.etag,
  modified: info.modified,
  created: info.created ?? info.modified,
  contentType: info.contentType ?? null,
});

/** Whether a name directly inside `path` forms a valid path. */
const isVisibleChild = (path: Path, name: string) =>
  isValidName(name) && isValidPath([...path, name]);

/**
 * The entries of the collection at `path` from a one-level listing under its marker key: each
 * common prefix with a valid name is a collection, and each other key with a valid name is a file,
 * unless a collection has its name. The collection's own marker is skipped.
 */
export const readLevel = (
  prefix: string,
  path: Path,
  objects: readonly ObjectInfo[],
  prefixes: readonly string[],
): Entry[] => {
  const base = markerKey(prefix, path);
  const collections = new Map<string, Entry>();
  for (const common of prefixes) {
    const name = common.slice(base.length, -1);
    if (common.startsWith(base) && isVisibleChild(path, name)) {
      collections.set(name, collectionEntry([...path, name]));
    }
  }
  const files: Entry[] = [];
  for (const object of objects) {
    const name = object.key.slice(base.length);
    if (!object.key.startsWith(base) || name.includes("/") || collections.has(name)) continue;
    if (isVisibleChild(path, name)) files.push(fileEntry([...path, name], object));
  }
  return [...collections.values(), ...files].toSorted(byName);
};

export interface Tree {
  /** The visible files under the collection, with their paths. */
  readonly files: readonly { readonly path: Path; readonly info: ObjectInfo }[];
  /** The collections under it, with a marker or without one. */
  readonly collections: readonly Path[];
  /** Whether a key under it forms no path, or a file is hidden by a collection of its name. */
  readonly hidden: boolean;
}

/** The tree under the collection at `path`, from a recursive listing under its marker key. */
export const readTree = (prefix: string, path: Path, objects: readonly ObjectInfo[]): Tree => {
  const base = markerKey(prefix, path);
  const files = new Map<string, { path: Path; info: ObjectInfo }>();
  const collections = new Map<string, Path>();
  let hidden = false;
  for (const object of objects) {
    if (!object.key.startsWith(base) || object.key === base) continue;
    const rest = object.key.slice(base.length);
    const marker = rest.endsWith("/");
    const names = (marker ? rest.slice(0, -1) : rest).split("/");
    const current: string[] = [...path];
    let valid = true;
    for (const [index, name] of names.entries()) {
      current.push(name);
      if (!isValidName(name) || !isValidPath(current)) {
        valid = false;
        break;
      }
      if (index < names.length - 1 || marker) collections.set(pathKey(current), [...current]);
    }
    if (!valid) hidden = true;
    else if (!marker) files.set(pathKey(current), { path: current, info: object });
  }
  for (const key of files.keys()) {
    if (collections.has(key)) {
      files.delete(key);
      hidden = true;
    }
  }
  return { files: [...files.values()], collections: [...collections.values()], hidden };
};

// --- Streams -----------------------------------------------------------------------------------

/** A stream of `body` that fails when it delivers more or fewer bytes than `size`, if stated. */
const countBytes = (
  body: ReadableStream<Uint8Array> | null,
  size: number | undefined,
  limit = MAX_UPLOAD_BYTES,
) => {
  const state = { failed: false, cancelled: false, tooLarge: false, bytes: 0 };
  const reader = body?.getReader();
  const stream = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const next = reader ? await reader.read() : { done: true as const };
          if (next.done) {
            if (size !== undefined && state.bytes !== size) throw new Error("the body ended short");
            controller.close();
            return;
          }
          state.bytes += next.value.byteLength;
          // A body of unknown length still stops at what one object may hold and later be copied.
          if (state.bytes > limit) {
            state.tooLarge = true;
            await reader?.cancel();
            throw new Error("the body is too large");
          }
          if (size !== undefined && state.bytes > size) {
            await reader?.cancel();
            throw new Error("the body is longer than stated");
          }
          controller.enqueue(next.value);
        } catch (error) {
          // A driver that gave up on the body cancelled it; that is the driver's failure.
          if (state.cancelled) return;
          state.failed = true;
          controller.error(error);
        }
      },
      async cancel(reason) {
        state.cancelled = true;
        await reader?.cancel(reason);
      },
    },
    // Read only when the driver asks, so nothing is read for a request that never starts.
    { highWaterMark: 0 },
  );
  /** Stops reading the body, also while the driver holds the counted stream. */
  const abort = async () => {
    await reader?.cancel().catch(() => undefined);
  };
  return { stream, state, abort };
};

/** A stream of `body` that fails rather than end before `expected` bytes. */
const expectBytes = (body: ReadableStream<Uint8Array>, expected: number) => {
  let received = 0;
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        controller.enqueue(chunk);
      },
      flush(controller) {
        if (received < expected) controller.error(new Error("the object ended short"));
      },
    }),
  );
};

const emptyStream = () =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.close();
    },
  });

// --- The adapter -------------------------------------------------------------------------------

/** A failure that ends an operation; `attempt` turns it into a result. */
class Stop extends Error {
  constructor(readonly failure: StorageFailure) {
    super(failure);
  }
}

const must = <T>(result: StorageResult<T>): T => {
  if (!result.ok) throw new Stop(result.failure);
  return result.value;
};

const attempt = async <T>(run: () => Promise<StorageResult<T>>): Promise<StorageResult<T>> => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Stop) return fail(error.failure);
    console.error("object store operation failed", error);
    return fail("unavailable");
  }
};

/**
 * Runs `work` on every item, at most `limit` at a time. Once one fails, no lane starts another
 * item, and the first failure is thrown only after every item under way has ended, so nothing
 * runs on behind a caller that cleans up after the failure.
 */
const inParallel = async <T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<void>,
) => {
  let next = 0;
  let failed = false;
  const lane = async () => {
    while (next < items.length && !failed) {
      const item = items[next];
      next += 1;
      try {
        if (item !== undefined) await work(item);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  const lanes = await Promise.allSettled(
    Array.from({ length: Math.min(limit, items.length) }, lane),
  );
  const rejected = lanes.find((settled) => settled.status === "rejected");
  if (rejected) throw rejected.reason;
};

/** What a path reaches, and what the store holds at its keys. */
interface Probe {
  readonly node: Node;
  /** The object at the file key, also when a collection hides it. */
  readonly file: ObjectInfo | null;
  /** Whether the collection has a marker object; the root counts as having one. */
  readonly marker: boolean;
}

const ROOT_PROBE: Probe = { node: "collection", file: null, marker: true };
const ABSENT_PROBE: Probe = { node: "absent", file: null, marker: false };

const EMPTY_PAGE: ListPage = { objects: [], prefixes: [], cursor: null };

/**
 * The driver with the reads of a refused key answered as finding nothing, so a name the store
 * refuses is absent, as it is on any backend that never kept it: a read, a delete or a lookup of
 * it answers 404, and an entry below it 409. So is the first page of a listing of a refused
 * prefix. Writes and copies still fail with `name-refused`.
 */
export const readingRefusedAsAbsent = (driver: ObjectStoreDriver): ObjectStoreDriver => {
  /**
   * Whether a key whose head or read the store refused is really absent. A refusal does not
   * always come from the key's name: AWS S3 answers HEAD of an object stored with a customer's
   * key (SSE-C) with a bare 400, and a proxy may too. Taking such an object for absent would let
   * a copy without overwrite, or a new file, replace it. A listing of the key as a prefix shows
   * the key first if it exists, since no longer key sorts before it; only when it does not, or the
   * store refuses that prefix too, is the key absent.
   */
  const confirmAbsent = async <T>(key: string, refused: StorageResult<T>) => {
    if (refused.ok || refused.failure !== "name-refused") return refused;
    const page = await driver.list(key, { recursive: true, limit: 1 });
    const listing: RefusedListing = !page.ok
      ? page.failure === "name-refused"
        ? "refused"
        : "failed"
      : page.value.objects.some((object) => object.key === key)
        ? "shows-key"
        : "not-key";
    const read = confirmRefusedRead(listing);
    if (read === "absent") return ok(null);
    if (!page.ok) return fail(page.failure);
    console.error("the store refused to read an object it lists", key);
    return fail("unavailable");
  };
  return {
    ...driver,
    head: async (key) => confirmAbsent(key, await driver.head(key)),
    get: async (key, range) => confirmAbsent(key, await driver.get(key, range)),
    list: async (key, listOptions) => {
      const page = await driver.list(key, listOptions);
      // Only the first page names the prefix alone. A later page that the store refuses was refused
      // for its cursor, not its prefix: taking it as the end would cut the listing short, and a
      // remove, copy or move would then act on part of a collection and report success.
      if (!page.ok && page.failure === "name-refused") {
        if (refusedPage(Boolean(listOptions.cursor)) === "empty") return ok(EMPTY_PAGE);
        console.error("the store refused a later page of a listing", key);
        return fail("unavailable");
      }
      return page;
    },
  };
};

export const createObjectStoreStorage = (options: ObjectStoreOptions): StorageBackend => {
  const { prefix, properties } = options;
  const driver = readingRefusedAsAbsent(options.driver);
  if (prefix !== "" && !prefix.endsWith("/")) {
    throw new Error("an object store's key prefix must be empty or end with /");
  }
  const now = options.now ?? Date.now;
  const maxFileSize = options.maxFileSize ?? MAX_UPLOAD_BYTES;
  const fits = (count: number) =>
    options.maxEntries === undefined || withinLimit(count, options.maxEntries);

  const probe = async (path: Path): Promise<Probe> => {
    if (path.length === 0) return ROOT_PROBE;
    const marker = markerKey(prefix, path);
    const [file, under] = await Promise.all([
      driver.head(fileKey(prefix, path)),
      driver.list(marker, { recursive: true, limit: 1 }),
    ]);
    const info = must(file);
    const first = must(under).objects[0];
    if (first) return { node: "collection", file: info, marker: first.key === marker };
    return { node: info ? "file" : "absent", file: info, marker: false };
  };

  /** Every key under `key`, page by page. */
  const listAll = async (key: string): Promise<ObjectInfo[]> => {
    const objects: ObjectInfo[] = [];
    let cursor: string | null = null;
    do {
      const page: ListPage = must(await driver.list(key, { recursive: true, cursor }));
      objects.push(...page.objects);
      cursor = page.cursor;
    } while (cursor !== null);
    return objects;
  };

  /** The entries directly inside the collection at `path`. */
  const listLevel = async (path: Path): Promise<Entry[]> => {
    const base = markerKey(prefix, path);
    const objects: ObjectInfo[] = [];
    const prefixes: string[] = [];
    let cursor: string | null = null;
    do {
      const page: ListPage = must(await driver.list(base, { recursive: false, cursor }));
      objects.push(...page.objects);
      prefixes.push(...page.prefixes);
      cursor = page.cursor;
    } while (cursor !== null);
    return readLevel(prefix, path, objects, prefixes);
  };

  /**
   * The paths that exist. Paths that share a parent, as the members of a collection do, are
   * found in one listing of the parent rather than two requests each.
   */
  const existingOf = async (paths: readonly Path[]): Promise<Path[]> => {
    const byParent = new Map<string, Path[]>();
    for (const path of paths) {
      const key = path.length === 0 ? "" : `/${pathKey(parentOf(path))}`;
      byParent.set(key, [...(byParent.get(key) ?? []), path]);
    }
    const found = await Promise.all(
      [...byParent.entries()].map(async ([key, group]): Promise<Path[]> => {
        const parent = group[0] ? parentOf(group[0]) : [];
        if (key === "" || group.length < 3) {
          const probes = await Promise.all(group.map((path) => probe(path)));
          return group.filter((_, index) => probes[index]?.node !== "absent");
        }
        if ((await probe(parent)).node !== "collection") return [];
        const names = new Set((await listLevel(parent)).map((entry) => entry.path.at(-1)));
        return group.filter((path) => names.has(path.at(-1)));
      }),
    );
    return found.flat();
  };

  /** The keys and etags of the entry at `path` and everything under it; fails when any is hidden. */
  const objectsOf = async (
    path: Path,
    found: Probe,
  ): Promise<readonly { readonly key: string; readonly etag: string; readonly size: number }[]> => {
    if (found.node === "file") {
      return [
        { key: fileKey(prefix, path), etag: found.file?.etag ?? "", size: found.file?.size ?? 0 },
      ];
    }
    if (found.node !== "collection") return [];
    if (found.file) throw new Stop("hidden-objects");
    const objects = await listAll(markerKey(prefix, path));
    if (readTree(prefix, path, objects).hidden) throw new Stop("hidden-objects");
    return objects;
  };

  /** The keys of the entry at `path` and everything under it; fails when any is hidden. */
  const keysOf = async (path: Path, found: Probe): Promise<string[]> =>
    (await objectsOf(path, found)).map((object) => object.key);

  /** Whether the objects at two keys hold the same bytes. */
  const sameBytes = async (first: string, second: string): Promise<boolean> => {
    const [x, y] = [must(await driver.get(first)), must(await driver.get(second))];
    const readers = [x?.body.getReader(), y?.body.getReader()];
    try {
      const [rx, ry] = readers;
      if (!x || !y || !rx || !ry || x.info.size !== y.info.size) return false;
      let bx = await nextChunk(rx);
      let by = await nextChunk(ry);
      while (bx !== null && by !== null) {
        const length = Math.min(bx.length, by.length);
        for (let index = 0; index < length; index += 1) if (bx[index] !== by[index]) return false;
        bx = bx.length === length ? await nextChunk(rx) : bx.subarray(length);
        by = by.length === length ? await nextChunk(ry) : by.subarray(length);
      }
      return bx === null && by === null;
    } finally {
      await Promise.all(
        readers.map(async (reader) => {
          await reader?.cancel().catch(() => undefined);
        }),
      );
    }
  };

  const removeKeys = async (keys: readonly string[]) => {
    for (let index = 0; index < keys.length; index += DELETE_BATCH) {
      must(await driver.delete(keys.slice(index, index + DELETE_BATCH)));
    }
  };

  /** Writes the marker of a collection that has none, so it outlives its last entry. */
  const keepCollection = async (path: Path, found: Probe) => {
    if (found.node !== "collection" || found.marker) return;
    must(await driver.put(markerKey(prefix, path), null, { length: 0, created: now() }));
  };

  const transfer = async (
    from: Path,
    to: Path,
    overwrite: boolean,
    move: boolean,
    shallow: boolean,
  ): Promise<StorageResult<{ readonly replaced: boolean }>> => {
    const [source, destination, destinationParent, sourceParent] = await Promise.all([
      probe(from),
      probe(to),
      to.length === 0 ? ABSENT_PROBE : probe(parentOf(to)),
      move && from.length > 0 ? probe(parentOf(from)) : ABSENT_PROBE,
    ]);
    const facts = {
      sourceIsRoot: from.length === 0,
      source: source.node,
      // Either path inside the other: replacing an ancestor of the source would delete the source.
      inside: isWithin(to, from) || (to.length > 0 && isWithin(from, to)),
      destinationIsRoot: to.length === 0,
      destination: destination.node,
      destinationParent: destinationParent.node,
      overwrite,
    };
    const outcome = move ? decideMove(facts) : decideCopy(facts);
    if (outcome.kind !== "proceed") return fail(failureOf(outcome.kind));

    // Everything that can fail on hidden objects or on the limit fails before anything changes.
    const sourceObjects =
      source.node === "collection" && shallow ? [] : await objectsOf(from, source);
    const sourceKeys = sourceObjects.map((object) => object.key);

    if (move && source.node === "collection") {
      const record = journalPath(from);
      const landing = landingPath(to);
      const recorded = must(await properties.get([record, landing]));
      const journal = readJournal(
        recorded[pathKey(record)]?.find((property) => property.name === JOURNAL)?.xml,
      );
      const landed = recorded[pathKey(landing)]?.find((property) => property.name === LANDING);
      // The stopped move to this destination, from this source, and no collection made at the
      // destination since: both records stand.
      const matches = journal?.to === pathKey(to) && landed?.xml === landingOf(from).xml;
      if (journal && resumeMove(matches, destination.node)) {
        if (!fits(sourceKeys.length)) return fail("too-many");
        const sourceMarker = markerKey(prefix, from);
        const targetMarker = markerKey(prefix, to);
        const targetOf = (key: string) => `${targetMarker}${key.slice(sourceMarker.length)}`;
        // The destination holds what the stopped move copied, as its clients have left it. Only
        // what the source has since added or changed is copied, and only over nothing.
        const pending = sourceObjects.filter(
          (object) => journal.copied.get(object.key.slice(sourceMarker.length)) !== object.etag,
        );
        const held = new Map((await listAll(targetMarker)).map((object) => [object.key, object]));
        // An object the destination holds is already there when it has the source's own etag. An
        // earlier resume may also have copied it, and a store may give a copy another etag; but an
        // attempt only says "maybe": the destination may since have been written by a client, so
        // only identical bytes make it ours. Any other object there is the client's, and the
        // source object is kept.
        for (const object of pending) {
          const there = held.get(targetOf(object.key));
          if (there === undefined || there.etag === object.etag) continue;
          const tried = journal.attempted.get(object.key.slice(sourceMarker.length));
          if (
            tried !== object.etag ||
            there.size !== object.size ||
            !(await sameBytes(object.key, there.key))
          ) {
            return fail("exists");
          }
        }
        const missing = pending.filter((object) => !held.has(targetOf(object.key)));
        // What a resume attempted stays only while its object is at the destination: one it did
        // not get to copy, or took away again, is not there to be taken for the client's.
        const before = new Map(
          [...journal.attempted].filter(([name]) => held.has(`${targetMarker}${name}`)),
        );
        const attempted = new Map(before);
        for (const object of missing)
          attempted.set(object.key.slice(sourceMarker.length), object.etag);
        if (missing.length > 0 || before.size !== journal.attempted.size) {
          // Before the first copy, so a stop between a copy and the record of it is recoverable.
          must(
            await properties.patch(
              record,
              [journalOf(to, [...journal.copied], [...attempted])],
              [],
            ),
          );
        }
        // What this request adds, it takes away again if the store refuses a name part-way, so
        // that answer is true.
        const added: string[] = [];
        try {
          await inParallel(
            missing.map((object) => object.key),
            PARALLEL_COPIES,
            async (key) => {
              if (must(await driver.copy(key, targetOf(key)))) added.push(targetOf(key));
            },
          );
        } catch (error) {
          if (!(error instanceof Stop) || error.failure !== "name-refused") throw error;
          // The keys it held got the same source's objects again; the source is whole.
          await removeKeys(added);
          must(
            await properties.patch(record, [journalOf(to, [...journal.copied], [...before])], []),
          );
          return fail(copyRefusal(false));
        }
        if (pending.length > 0) {
          // Recorded before the source goes, so a retry of a resume that stops from here on does
          // not take what this one brought over for the client's.
          const copied = new Map(journal.copied);
          for (const object of pending)
            copied.set(object.key.slice(sourceMarker.length), object.etag);
          must(await properties.patch(record, [journalOf(to, [...copied], [...attempted])], []));
        }
        await keepCollection(parentOf(from), sourceParent);
        must(await properties.moveTree(from, to));
        await removeKeys(sourceKeys);
        must(await properties.removeTree(record));
        must(await properties.removeTree(landing));
        return ok({ replaced: true });
      }
    }
    const replacedKeys = outcome.replaces ? await keysOf(to, destination) : [];
    // A replaced destination is listed and removed in the same request, so it counts as well.
    if (!fits(sourceKeys.length + replacedKeys.length)) return fail("too-many");

    if (outcome.replaces) {
      await keepCollection(parentOf(to), destinationParent);
      await removeKeys(replacedKeys);
    }
    if (move) await keepCollection(parentOf(from), sourceParent);
    must(await properties.removeTree(to));
    // What arrives at the destination is not what a stopped move of that path, or of a path in it,
    // recorded: such a record would make a later move of the new content resume.
    must(await properties.removeTree(journalPath(to)));
    must(await properties.removeTree(landingPath(to)));

    // The keys this request has written at the destination, which held none of them: what it
    // takes away again when the store refuses one of the names part-way.
    const written: string[] = [];
    try {
      if (source.node === "file") {
        if (!must(await driver.copy(fileKey(prefix, from), fileKey(prefix, to)))) {
          return fail("not-found");
        }
      } else {
        const sourceMarker = markerKey(prefix, from);
        const targetMarker = markerKey(prefix, to);
        const copy = async (key: string) => {
          const target = `${targetMarker}${key.slice(sourceMarker.length)}`;
          // An object that went away since the listing is no longer part of the tree.
          if (must(await driver.copy(key, target))) written.push(target);
        };
        if (shallow || !source.marker) {
          must(await driver.put(targetMarker, null, { length: 0, created: now() }));
          written.push(targetMarker);
        } else if (sourceKeys.includes(sourceMarker)) {
          // The marker goes first, so a store that refuses the destination's name refuses it
          // before any entry arrives there.
          await copy(sourceMarker);
        }
        await inParallel(
          sourceKeys.filter((key) => key !== sourceMarker),
          PARALLEL_COPIES,
          copy,
        );
      }
    } catch (error) {
      if (!(error instanceof Stop) || error.failure !== "name-refused") throw error;
      // A store may refuse a key below the destination only once others arrived there, such as
      // one past AWS S3's 1,024 bytes. The source is whole, since nothing of it has gone yet, and
      // the destination goes back to holding nothing, so the answer can say what changed: nothing,
      // or, when the request was to replace an entry, that entry, which was already removed.
      await removeKeys(written);
      return fail(copyRefusal(outcome.replaces));
    }

    if (move) {
      // Recorded before the properties move: from here on, a retry resumes.
      if (source.node === "collection") {
        const sourceMarker = markerKey(prefix, from);
        const copied = sourceObjects.map((object): [string, string] => [
          object.key.slice(sourceMarker.length),
          object.etag,
        ]);
        must(await properties.patch(landingPath(to), [landingOf(from)], []));
        must(await properties.patch(journalPath(from), [journalOf(to, copied)], []));
      }
      must(await properties.moveTree(from, to));
      await removeKeys(sourceKeys);
      // Also drops records that stopped moves of collections inside the source left.
      if (source.node === "collection") {
        must(await properties.removeTree(journalPath(from)));
        must(await properties.removeTree(landingPath(to)));
      }
    } else if (shallow) {
      const own = must(await properties.get([from]))[pathKey(from)] ?? [];
      if (own.length > 0) must(await properties.patch(to, own, []));
    } else {
      must(await properties.copyTree(from, to));
    }
    return ok({ replaced: outcome.replaces });
  };

  return {
    stat: (path) =>
      attempt(async () => {
        const found = await probe(path);
        if (found.node === "collection") return ok(collectionEntry(path));
        if (found.node === "file" && found.file) return ok(fileEntry(path, found.file));
        return fail("not-found");
      }),

    list: (path) =>
      attempt(async () => {
        const found = await probe(path);
        if (found.node === "absent") return fail("not-found");
        if (found.node === "file") return fail("not-collection");
        return ok(await listLevel(path));
      }),

    read: (path, range?: ByteRange) =>
      attempt(async () => {
        const found = await probe(path);
        if (found.node === "absent") return fail("not-found");
        if (found.node === "collection" || !found.file) return fail("is-collection");
        const size = found.file.size;
        const start = Math.min(range?.start ?? 0, size);
        const stop = Math.min(range?.stop ?? size, size);
        if (stop <= start) return ok({ entry: fileEntry(path, found.file), body: emptyStream() });
        const whole = start === 0 && stop === size;
        const read = must(
          await driver.get(fileKey(prefix, path), whole ? undefined : { start, stop }),
        );
        if (!read) return fail("not-found");
        const expected = whole ? read.info.size : stop - start;
        return ok({ entry: fileEntry(path, read.info), body: expectBytes(read.body, expected) });
      }),

    write: (path, body, writeOptions) =>
      attempt(async () => {
        const cancel = () => body?.cancel().catch(() => undefined);
        const [target, parent] = await Promise.all([probe(path), probe(parentOf(path))]).catch(
          async (error: unknown) => {
            await cancel();
            throw error;
          },
        );
        const outcome = decideWrite(target.node, parent.node);
        if (outcome.kind !== "proceed") {
          await cancel();
          return fail(failureOf(outcome.kind));
        }
        if (writeOptions.ifAbsent && target.node !== "absent") {
          await cancel();
          return fail("exists");
        }
        // The store decides this again when it commits; this refuses a stale ETag before the upload.
        if (writeOptions.ifMatch !== undefined && target.file?.etag !== writeOptions.ifMatch) {
          await cancel();
          return fail("precondition-failed");
        }
        const { size } = writeOptions;
        if (size !== undefined && size > maxFileSize) {
          await cancel();
          return fail("too-large");
        }
        const counted = countBytes(body, size, maxFileSize);
        try {
          const key = fileKey(prefix, path);
          const put = await driver.put(key, counted.stream, {
            length: size,
            contentType: writeOptions.contentType,
            created: target.file?.created ?? target.file?.modified ?? now(),
            ifNoneMatch: writeOptions.ifAbsent,
            ifMatch: writeOptions.ifMatch,
          });
          if (counted.state.tooLarge) return fail("too-large");
          if (counted.state.failed) return fail("size-mismatch");
          const { etag } = must(put);
          // A new file takes no properties that an entry of its name left behind. They go once the
          // store has accepted the file, so a write it refuses leaves the properties of whatever
          // won the key; if they cannot go, the new file goes with them rather than stay with them.
          if (!outcome.replaces) {
            const dropped = await properties.removeTree(path).catch(() => fail("unavailable"));
            if (!dropped.ok) {
              await driver.delete([key]).catch(() => undefined);
              return fail(dropped.failure);
            }
          }
          const stored = must(await driver.head(key));
          const entry = fileEntry(
            path,
            stored ?? {
              key,
              size: counted.state.bytes,
              etag,
              modified: now(),
              contentType: writeOptions.contentType,
            },
          );
          return ok({ entry, created: !outcome.replaces });
        } finally {
          await counted.abort();
        }
      }),

    createCollection: (path) =>
      attempt(async () => {
        const [target, parent] = await Promise.all([probe(path), probe(parentOf(path))]);
        const outcome = decideMkcol(
          path.length === 0,
          target.node,
          path.length === 0 ? "absent" : parent.node,
        );
        if (outcome.kind !== "proceed") return fail(failureOf(outcome.kind));
        must(await properties.removeTree(path));
        // A record that a stopped move of an earlier collection here left belongs to nothing now.
        must(await properties.removeTree(journalPath(path)));
        must(await properties.removeTree(landingPath(path)));
        must(await driver.put(markerKey(prefix, path), null, { length: 0, created: now() }));
        return ok(collectionEntry(path));
      }),

    remove: (path) =>
      attempt(async () => {
        const [target, parent] = await Promise.all([
          probe(path),
          path.length > 1 ? probe(parentOf(path)) : ROOT_PROBE,
        ]);
        const outcome = decideRemove(path.length === 0, target.node);
        if (outcome.kind !== "proceed") return fail(failureOf(outcome.kind));
        const keys = await keysOf(path, target);
        await keepCollection(parentOf(path), parent);
        await removeKeys(keys);
        must(await properties.removeTree(path));
        // A record of a stopped move of what was removed belongs to nothing now.
        if (path.length > 0) {
          must(await properties.removeTree(journalPath(path)));
          must(await properties.removeTree(landingPath(path)));
        }
        return ok(null);
      }),

    copy: (from, to, { overwrite, shallow }) =>
      attempt(() => transfer(from, to, overwrite, false, shallow)),

    move: (from, to, { overwrite }) => attempt(() => transfer(from, to, overwrite, true, false)),

    properties: (paths) =>
      attempt(async () => {
        const existing = await existingOf(paths);
        const stored = must(await properties.get(existing));
        // Object.fromEntries defines every key as its own, also `__proto__`, which an assignment would not.
        return ok(
          Object.fromEntries(existing.map((path) => [pathKey(path), stored[pathKey(path)] ?? []])),
        );
      }),

    patchProperties: (path, set, remove) =>
      attempt(async () => {
        if ((await probe(path)).node === "absent") return fail("not-found");
        return properties.patch(path, set, remove);
      }),

    usage: () =>
      attempt(async () => {
        const tree = readTree(prefix, [], await listAll(prefix));
        const bytes = tree.files.reduce((sum, file) => sum + file.info.size, 0);
        return ok({ files: tree.files.length, collections: tree.collections.length, bytes });
      }),

    // The objects stay in the bucket; only the properties Davloom kept for them go.
    release: () => properties.removeTree([]),
  };
};
