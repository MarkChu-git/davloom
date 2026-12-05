import { pathKey, type Path } from "@davloom/core";
import type { LockRecord, Repositories } from "@davloom/database/repositories";
import { GUARD_MS, type Lock, type LockStore } from "@davloom/webdav";

// The LockStore of the WebDAV engine on the instance database's dav_locks table.

const toPath = (key: string): Path => (key === "" ? [] : key.split("/"));

const toLock = (record: LockRecord): Lock => ({
  token: record.token,
  root: toPath(record.root),
  depth: record.depth === "0" ? "0" : "infinity",
  scope: record.scope === "shared" ? "shared" : "exclusive",
  owner: record.owner,
  timeout: record.timeout,
  expires: record.expiresAt,
});

/** Every ancestor of a path, the path itself included, as keys. */
const ancestors = (path: Path) =>
  path.map((_, index) => pathKey(path.slice(0, index + 1))).concat("");

export const createSqlLockStore = (locks: Repositories["locks"]): LockStore => ({
  covering: async (path, { descendants, now }) => {
    const key = pathKey(path);
    const records = await locks.find(ancestors(path), descendants ? key : null, now);
    return records
      .map(toLock)
      .filter(
        (lock) =>
          pathKey(lock.root) === key ||
          lock.depth === "infinity" ||
          (descendants && lock.root.length > path.length),
      );
  },
  create: async (lock, now) => {
    // A lock that has run out is ignored when read but not deleted, so the table would only grow.
    // A new lock is the moment to drop them: the work is one statement that deletes nothing when
    // nothing has expired.
    await locks.purge(now);
    return await locks.createIfFree(
      {
        token: lock.token,
        root: pathKey(lock.root),
        depth: lock.depth,
        scope: lock.scope,
        owner: lock.owner,
        timeout: lock.timeout,
        expiresAt: lock.expires,
      },
      ancestors(lock.root.slice(0, -1)).filter((key) => key !== pathKey(lock.root)),
      now,
    );
  },
  refresh: async (token, timeout, expires, now) => {
    const record = await locks.refresh(token, timeout, expires, now);
    return record ? toLock(record) : null;
  },
  remove: (token) => locks.remove(token),
  removeMany: (tokens) => locks.removeMany(tokens),
  guard: async (checks, submitted, now) => {
    if (checks.length === 0) return { release: () => Promise.resolve() };
    const id = crypto.randomUUID();
    const guards = checks.map(({ path, descendants }, index) => ({
      token: `guard:${id}:${index}`,
      root: pathKey(path),
      descendants,
      ancestors: ancestors(path),
    }));
    const stored = await locks.guard(guards, [...submitted], now, now + GUARD_MS, GUARD_MS / 1000);
    if (!stored) return null;
    return { release: () => locks.removeMany(guards.map(({ token }) => token)) };
  },
});
