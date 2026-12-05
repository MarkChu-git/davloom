import { and, count, eq, exists, inArray, or, sql } from "drizzle-orm";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema";

// The records Davloom keeps in its SQL database, written once against Drizzle's SQLite dialect so
// the same queries run on D1 and on Bun SQLite.

// oxlint-disable-next-line typescript/no-explicit-any -- the run result differs between D1 and Bun SQLite
export type Database = BaseSQLiteDatabase<"async" | "sync", any, typeof schema>;

export interface BackendRecord {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly config: unknown;
  readonly secretKey: string | null;
  readonly createdAt: Date;
}

export interface MountRecord {
  readonly id: string;
  readonly name: string;
  readonly backendId: string;
  readonly backendKind: string;
  readonly root: string;
  readonly createdAt: Date;
}

export interface ApiKeyRecord {
  readonly id: string;
  readonly name: string | null;
  readonly start: string | null;
  readonly enabled: boolean;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
  readonly metadata: unknown;
  readonly lastUsedAt: Date | null;
}

export interface LockRecord {
  readonly token: string;
  readonly root: string;
  readonly depth: string;
  readonly scope: string;
  readonly owner: string;
  readonly timeout: number;
  readonly expiresAt: number;
}

/**
 * Reads a key's metadata. Text that is not JSON comes back as it is, a string, so the services can
 * tell metadata that cannot be read from metadata that is absent, and refuse the key.
 */
const parseMetadata = (value: string | null): unknown => {
  if (value === null) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    // Metadata is a JSON object. A JSON string, such as one stringified twice, cannot be read as
    // one, so it comes back as the text it is and the key is refused.
    return typeof parsed === "string" ? value : parsed;
  } catch {
    return value;
  }
};

const toApiKey = (row: typeof schema.apikey.$inferSelect): ApiKeyRecord => ({
  id: row.id,
  name: row.name,
  start: row.start,
  enabled: row.enabled ?? true,
  expiresAt: row.expiresAt,
  createdAt: row.createdAt,
  metadata: parseMetadata(row.metadata),
  lastUsedAt: row.lastRequest,
});

/** Whether a SQL error is a unique constraint failure, on D1 or on Bun SQLite. */
export const isUniqueViolation = (error: unknown): boolean => {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    if (/UNIQUE constraint failed/i.test(current.message)) return true;
  }
  return false;
};

/**
 * The most keys bound one parameter each. D1 binds at most 100 parameters to a statement, and a
 * lock query binds a few more of its own.
 */
const BOUND_KEYS = 80;

/**
 * Whether a lock's root is one of `keys`. Up to `BOUND_KEYS` keys bind one parameter each, which
 * reads only the matching rows. A deeper path, of up to 450 names, sends its keys as one JSON
 * parameter instead: D1 counts every row `json_each` yields as read, so only those paths pay that.
 */
const rootIn = (keys: readonly string[], bound = BOUND_KEYS) =>
  keys.length <= bound
    ? inArray(schema.davLocks.root, [...keys])
    : sql`${schema.davLocks.root} IN (SELECT value FROM json_each(${JSON.stringify(keys)}))`;

/**
 * Roots strictly under `key`: SQLite compares text as UTF-8 bytes, and every key that starts with
 * `key/` sorts from `key/` up to, not including, `key0`, since "0" follows "/".
 */
const strictlyUnder = (key: string) =>
  and(sql`${schema.davLocks.root} >= ${`${key}/`}`, sql`${schema.davLocks.root} < ${`${key}0`}`);

/** A write guard is a lock row whose token starts with this: `find` never returns one. */
const notGuard = sql`${schema.davLocks.token} NOT LIKE 'guard:%'`;

/** The keys one guard row binds at most, so that a guard over four paths stays under D1's 100. */
const GUARD_BOUND_KEYS = 8;

export interface GuardRecord {
  /** The row's token, `guard:<id>:<n>`. */
  readonly token: string;
  /** The key of the path the guard protects. */
  readonly root: string;
  /** Whether the locks under the path matter too. */
  readonly descendants: boolean;
  /** The keys of the path and of every ancestor of it, "" included. */
  readonly ancestors: readonly string[];
}

export const createRepositories = (db: Database) => ({
  users: {
    /**
     * The users who can sign in, those with an account row. A sign-up writes the user and then its
     * account in two statements, so a failure between them leaves a user who is no owner.
     */
    count: async () =>
      (
        await db
          .select({ value: count() })
          .from(schema.user)
          .where(
            exists(
              db.select().from(schema.account).where(eq(schema.account.userId, schema.user.id)),
            ),
          )
      )[0]?.value ?? 0,
  },
  backends: {
    list: async (): Promise<BackendRecord[]> =>
      await db
        .select({
          id: schema.storageBackends.id,
          name: schema.storageBackends.name,
          kind: schema.storageBackends.kind,
          config: schema.storageBackends.config,
          secretKey: schema.storageBackends.secretKey,
          createdAt: schema.storageBackends.createdAt,
        })
        .from(schema.storageBackends)
        .orderBy(schema.storageBackends.createdAt),
    create: async (record: {
      id: string;
      name: string;
      kind: string;
      config: unknown;
      secretKey?: string | null;
    }) => {
      const now = new Date();
      await db.insert(schema.storageBackends).values({ ...record, createdAt: now, updatedAt: now });
    },
    update: async (
      id: string,
      change: { name: string; config: unknown; secretKey: string | null },
    ): Promise<boolean> =>
      (
        await db
          .update(schema.storageBackends)
          .set({ ...change, updatedAt: new Date() })
          .where(eq(schema.storageBackends.id, id))
          .returning({ id: schema.storageBackends.id })
      ).length > 0,
    remove: async (id: string): Promise<boolean> =>
      (
        await db
          .delete(schema.storageBackends)
          .where(eq(schema.storageBackends.id, id))
          .returning({ id: schema.storageBackends.id })
      ).length > 0,
  },
  mounts: {
    list: async (): Promise<MountRecord[]> =>
      await db
        .select({
          id: schema.mounts.id,
          name: schema.mounts.name,
          backendId: schema.mounts.backendId,
          backendKind: schema.storageBackends.kind,
          root: schema.mounts.root,
          createdAt: schema.mounts.createdAt,
        })
        .from(schema.mounts)
        .innerJoin(schema.storageBackends, eq(schema.mounts.backendId, schema.storageBackends.id))
        .orderBy(schema.mounts.name),
    create: async (record: { id: string; name: string; backendId: string; root: string }) => {
      const now = new Date();
      await db.insert(schema.mounts).values({ ...record, createdAt: now, updatedAt: now });
    },
    rename: async (id: string, name: string) =>
      (
        await db
          .update(schema.mounts)
          .set({ name, updatedAt: new Date() })
          .where(eq(schema.mounts.id, id))
          .returning({ id: schema.mounts.id })
      ).length > 0,
    retarget: async (id: string, backendId: string, root: string) =>
      (
        await db
          .update(schema.mounts)
          .set({ backendId, root, updatedAt: new Date() })
          .where(eq(schema.mounts.id, id))
          .returning({ id: schema.mounts.id })
      ).length > 0,
    remove: async (id: string) =>
      (
        await db
          .delete(schema.mounts)
          .where(eq(schema.mounts.id, id))
          .returning({ id: schema.mounts.id })
      ).length > 0,
  },
  apiKeys: {
    /** The key whose stored hash is `hash`. One read, and no write, per WebDAV request. */
    findByHash: async (hash: string): Promise<ApiKeyRecord | null> => {
      const row = (
        await db.select().from(schema.apikey).where(eq(schema.apikey.key, hash)).limit(1)
      )[0];
      return row ? toApiKey(row) : null;
    },
    list: async (): Promise<ApiKeyRecord[]> =>
      (await db.select().from(schema.apikey).orderBy(schema.apikey.createdAt)).map(toApiKey),
    remove: async (id: string) =>
      (
        await db
          .delete(schema.apikey)
          .where(eq(schema.apikey.id, id))
          .returning({ id: schema.apikey.id })
      ).length > 0,
    rename: async (id: string, name: string) =>
      (
        await db
          .update(schema.apikey)
          .set({ name, updatedAt: new Date() })
          .where(eq(schema.apikey.id, id))
          .returning({ id: schema.apikey.id })
      ).length > 0,
    /** Keeps when a WebDAV client last signed in with the key, in Better Auth's own column. */
    recordUse: async (id: string, at: Date): Promise<void> => {
      await db.update(schema.apikey).set({ lastRequest: at }).where(eq(schema.apikey.id, id));
    },
  },
  locks: {
    /** Locks rooted at any of `roots`, or, with `under`, rooted under it. */
    find: async (
      roots: readonly string[],
      under: string | null,
      now: number,
    ): Promise<LockRecord[]> => {
      const rooted = rootIn(roots);
      const match =
        under === null ? rooted : or(rooted, under === "" ? sql`1 = 1` : strictlyUnder(under));
      return await db
        .select()
        .from(schema.davLocks)
        .where(and(match, notGuard, sql`${schema.davLocks.expiresAt} > ${now}`));
    },
    /**
     * Stores one guard row for each of `guards`, all or none, in one statement that finds no
     * unexpired lock, outside `submitted`, covering any of them: the check of the locks and the
     * guard are one step. Returns whether the guards were stored. A guard is a lock row, so
     * `createIfFree` refuses a lock that conflicts with it, and guards never refuse one another.
     */
    guard: async (
      guards: readonly GuardRecord[],
      submitted: readonly string[],
      now: number,
      expiresAt: number,
      timeout: number,
    ): Promise<boolean> => {
      const t = schema.davLocks;
      const covering = or(
        ...guards.map(({ root, ancestors, descendants }) =>
          or(
            eq(t.root, root),
            and(eq(t.depth, "infinity"), rootIn(ancestors, GUARD_BOUND_KEYS)),
            descendants ? (root === "" ? sql`1` : strictlyUnder(root)) : sql`0`,
          ),
        ),
      );
      const blocking = and(
        sql`${t.expiresAt} > ${now}`,
        notGuard,
        sql`${t.token} NOT IN (SELECT value FROM json_each(${JSON.stringify(submitted)}))`,
        covering,
      );
      const rows = sql.join(
        guards.map(
          ({ token, root, descendants }) =>
            sql`SELECT ${token} AS token, ${root} AS root, ${descendants ? "infinity" : "0"} AS depth, 'exclusive' AS scope, '' AS owner, ${timeout} AS timeout, ${expiresAt} AS expires_at`,
        ),
        sql` UNION ALL `,
      );
      const inserted = await db.all<{ token: string }>(
        sql`INSERT INTO dav_locks (token, root, depth, scope, owner, timeout, expires_at)
            SELECT * FROM (${rows})
            WHERE NOT EXISTS (SELECT 1 FROM dav_locks WHERE ${blocking})
            RETURNING token`,
      );
      return inserted.length > 0;
    },
    create: async (lock: LockRecord) => {
      await db.insert(schema.davLocks).values(lock);
    },
    /**
     * Stores a lock unless an unexpired lock conflicts with it, in one statement, so two requests
     * can never both get conflicting locks. `ancestors` holds the keys of every proper ancestor of
     * the lock's root, the root "" included. Returns whether the lock was stored.
     */
    createIfFree: async (
      lock: LockRecord,
      ancestors: readonly string[],
      now: number,
    ): Promise<boolean> => {
      const t = schema.davLocks;
      const covered = or(
        eq(t.root, lock.root),
        ancestors.length > 0 ? and(eq(t.depth, "infinity"), rootIn(ancestors)) : sql`0`,
        lock.depth === "infinity" ? (lock.root === "" ? sql`1` : strictlyUnder(lock.root)) : sql`0`,
      );
      const scopes = lock.scope === "exclusive" ? sql`1` : eq(t.scope, "exclusive");
      const conflicting = and(sql`${t.expiresAt} > ${now}`, covered, scopes);
      const inserted = await db.all<{ token: string }>(
        sql`INSERT INTO dav_locks (token, root, depth, scope, owner, timeout, expires_at)
            SELECT ${lock.token}, ${lock.root}, ${lock.depth}, ${lock.scope}, ${lock.owner}, ${lock.timeout}, ${lock.expiresAt}
            WHERE NOT EXISTS (SELECT 1 FROM dav_locks WHERE ${conflicting})
            RETURNING token`,
      );
      return inserted.length > 0;
    },
    refresh: async (token: string, timeout: number, expiresAt: number, now: number) =>
      (
        await db
          .update(schema.davLocks)
          .set({ timeout, expiresAt })
          .where(and(eq(schema.davLocks.token, token), sql`${schema.davLocks.expiresAt} > ${now}`))
          .returning()
      )[0] ?? null,
    remove: async (token: string) =>
      (
        await db
          .delete(schema.davLocks)
          .where(eq(schema.davLocks.token, token))
          .returning({ token: schema.davLocks.token })
      ).length > 0,
    /** Deletes the rows with these tokens, however many, whether locks or guards. */
    removeMany: async (tokens: readonly string[]) => {
      if (tokens.length === 0) return;
      await db
        .delete(schema.davLocks)
        .where(
          sql`${schema.davLocks.token} IN (SELECT value FROM json_each(${JSON.stringify(tokens)}))`,
        );
    },
    /** Deletes expired locks; run now and then so the table stays small. */
    purge: async (now: number) => {
      await db.delete(schema.davLocks).where(sql`${schema.davLocks.expiresAt} <= ${now}`);
    },
  },
});

export type Repositories = ReturnType<typeof createRepositories>;
