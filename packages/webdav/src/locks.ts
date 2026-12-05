import { isWithin, type Path } from "@davloom/core";
import {
  lockConflicts,
  lockCovers,
  lockRefuses,
  type LockPlace,
  type LockScope,
} from "@davloom/laws";

export type { LockScope };

export interface Lock {
  /** The lock token, a `urn:uuid:` URI. */
  readonly token: string;
  readonly root: Path;
  readonly depth: "0" | "infinity";
  readonly scope: LockScope;
  /** The `DAV:owner` element as the client sent it, serialized, or empty. */
  readonly owner: string;
  /** The timeout the server granted, in seconds. */
  readonly timeout: number;
  /** When the lock expires, in milliseconds since the epoch. */
  readonly expires: number;
}

/** How long a write guard holds, in milliseconds: a guard that a crashed request left expires. */
export const GUARD_MS = 5 * 60 * 1000;

/** A path a write is about to change, and whether the locks under it matter too. */
export interface LockCheck {
  readonly path: Path;
  readonly descendants: boolean;
}

/** What a write holds over the paths it checked, from its check of the locks to its end. */
export interface WriteGuard {
  /** Drops the guard; the paths are open to new locks again. */
  release(): Promise<void>;
}

/** Where locks live. Paths are paths of the WebDAV namespace, mounts included. */
export interface LockStore {
  /**
   * The unexpired locks that cover `path`: a lock on the path itself, or a depth-infinity lock on
   * an ancestor. With `descendants`, also every lock whose root lies under the path.
   */
  covering(
    path: Path,
    options: { readonly descendants: boolean; readonly now: number },
  ): Promise<Lock[]>;
  /**
   * Stores a lock unless an unexpired lock or write guard conflicts with it, atomically, so two
   * requests never both get conflicting locks. Returns whether the lock was stored.
   */
  create(lock: Lock, now: number): Promise<boolean>;
  /** Extends an unexpired lock; null when no such lock exists. */
  refresh(token: string, timeout: number, expires: number, now: number): Promise<Lock | null>;
  remove(token: string): Promise<boolean>;
  /** Removes the locks with these tokens. */
  removeMany(tokens: readonly string[]): Promise<void>;
  /**
   * Guards what a write is about to change: in one step, fails when an unexpired lock covers one
   * of the checks and its token is not in `submitted`, and otherwise keeps `create` from storing a
   * lock that would cover them until the guard is released or runs out (GUARD_MS). The check of
   * the locks and the write are two systems, so the write is atomic with the check only through
   * this: a lock granted between them is refused, never written under. Guards never show as locks
   * and never refuse one another. Null when a lock blocks.
   */
  guard(
    checks: readonly LockCheck[],
    submitted: ReadonlySet<string>,
    now: number,
  ): Promise<WriteGuard | null>;
}

/** Where `root` lies, seen from `path`. */
export const placeOf = (root: Path, path: Path): LockPlace =>
  isWithin(path, root)
    ? root.length === path.length
      ? "same"
      : "above"
    : isWithin(root, path)
      ? "below"
      : "apart";

/** Whether a lock covers a path, with or without the locks under the path (law lock_covers_exact). */
export const covers = (lock: Lock, path: Path, descendants: boolean): boolean =>
  lockCovers(lock.depth, placeOf(lock.root, path), descendants);

/** Two locks conflict unless both are shared (law lock_conflict_exact). */
export const conflicts = (existing: Lock, scope: LockScope) => lockConflicts(existing.scope, scope);

/** Whether a held lock refuses a new one (law lock_refuses_exact). */
export const refuses = (held: Lock, wanted: Lock) =>
  lockRefuses(held, placeOf(held.root, wanted.root), wanted);

export const createMemoryLockStore = (): LockStore => {
  const locks = new Map<string, Lock>();
  const guards = new Map<string, Lock[]>();
  const live = (now: number) => [...locks.values()].filter((lock) => lock.expires > now);
  const liveGuards = (now: number) =>
    [...guards.values()].flat().filter((guard) => guard.expires > now);
  return {
    covering: (path, { descendants, now }) =>
      Promise.resolve(live(now).filter((lock) => covers(lock, path, descendants))),
    create: (lock, now) => {
      const blocked = [...live(now), ...liveGuards(now)].some((held) => refuses(held, lock));
      if (!blocked) locks.set(lock.token, lock);
      return Promise.resolve(!blocked);
    },
    refresh: (token, timeout, expires, now) => {
      const lock = locks.get(token);
      if (!lock || lock.expires <= now) return Promise.resolve(null);
      const refreshed = { ...lock, timeout, expires };
      locks.set(token, refreshed);
      return Promise.resolve(refreshed);
    },
    remove: (token) => Promise.resolve(locks.delete(token)),
    removeMany: (tokens) => {
      for (const token of tokens) locks.delete(token);
      return Promise.resolve();
    },
    guard: (checks, submitted, now) => {
      const blocked = live(now).some(
        (lock) =>
          !submitted.has(lock.token) &&
          checks.some(({ path, descendants }) => covers(lock, path, descendants)),
      );
      if (blocked) return Promise.resolve(null);
      const id = `guard:${crypto.randomUUID()}`;
      guards.set(
        id,
        checks.map(({ path, descendants }) => ({
          token: id,
          root: path,
          depth: descendants ? "infinity" : "0",
          scope: "exclusive",
          owner: "",
          timeout: GUARD_MS / 1000,
          expires: now + GUARD_MS,
        })),
      );
      return Promise.resolve({
        release: () => {
          guards.delete(id);
          return Promise.resolve();
        },
      });
    },
  };
};

export interface IfCondition {
  readonly not: boolean;
  readonly kind: "token" | "etag";
  readonly value: string;
}

export interface IfList {
  /** The resource the list applies to, as a URL; null for the request's own resource. */
  readonly resource: string | null;
  readonly conditions: readonly IfCondition[];
}

const isSpace = (char: string | undefined) => char === " " || char === "\t";

/**
 * Reads one condition at `at` in a list: `<token>` or `[entity-tag]`, after an optional `Not`.
 * An entity tag is read as a quoted string, so a `)` or `]` inside it is part of the tag; a value
 * in `[...]` that does not start a quoted string (an unquoted one, which no tag is) reads up to the
 * next `]`, and never equals a tag. Returns the condition and where it ends, or null.
 */
const readCondition = (
  text: string,
  at: number,
): { condition: IfCondition; end: number } | null => {
  let index = at;
  let not = false;
  if (/^not(?![A-Za-z0-9_])/i.test(text.slice(index, index + 4))) {
    not = true;
    index += 3;
    while (isSpace(text[index])) index += 1;
  }
  if (text[index] === "<") {
    const close = text.indexOf(">", index);
    if (close === -1) return null;
    return {
      condition: { not, kind: "token", value: text.slice(index + 1, close) },
      end: close + 1,
    };
  }
  if (text[index] !== "[") return null;
  index += 1;
  while (isSpace(text[index])) index += 1;
  let close: number;
  if (text[index] === '"' || (text[index] === "W" && text[index + 1] === "/")) {
    const open = text.indexOf('"', index);
    const stop = open === -1 ? -1 : text.indexOf('"', open + 1);
    if (stop === -1) return null;
    close = stop + 1;
    while (isSpace(text[close])) close += 1;
    if (text[close] !== "]") return null;
  } else {
    close = text.indexOf("]", index);
    if (close === -1) return null;
  }
  return {
    condition: { not, kind: "etag", value: text.slice(index, close).trim() },
    end: close + 1,
  };
};

/** Parses an If header (RFC 4918 §10.4); null when malformed. */
export const parseIfHeader = (header: string): IfList[] | null => {
  const text = header.trim();
  const lists: IfList[] = [];
  let index = 0;
  let resource: string | null = null;
  let tagged: boolean | undefined;
  const skip = () => {
    while (isSpace(text[index])) index += 1;
  };
  while (index < text.length) {
    if (text[index] === "<") {
      const end = text.indexOf(">", index);
      if (end === -1 || tagged === false) return null;
      tagged = true;
      resource = text.slice(index + 1, end);
      index = end + 1;
      skip();
      if (text[index] !== "(") return null;
      continue;
    }
    if (text[index] !== "(") return null;
    tagged ??= false;
    index += 1;
    const conditions: IfCondition[] = [];
    for (;;) {
      skip();
      if (index >= text.length) return null;
      if (text[index] === ")") break;
      const read = readCondition(text, index);
      if (read === null) return null;
      conditions.push(read.condition);
      index = read.end;
    }
    index += 1;
    skip();
    if (conditions.length === 0) return null;
    lists.push({ resource: tagged ? resource : null, conditions });
  }
  return lists.length > 0 ? lists : null;
};
