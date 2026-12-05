# WebDAV protocol state: TLA+ models

Three machines, checked with TLC 2.19. Nothing here changes product code.

Rerun everything (about 8 minutes, at most 2 TLC workers):

```
formal/webdav/run-all.sh /path/to/tla2tools.jar      # prints one result line per model and mutant
cd formal/webdav && java -XX:+UseParallelGC -cp tla2tools.jar tlc2.TLC -workers 2 -config RequestRaces.cfg RequestRaces.tla
```

Each `.cfg` starts with a comment that says what TLC is expected to report. `mutants/make.sh` shows
how each mutant is produced from its base spec (a `sed` edit of one guard).

Sync point: the code was read at commit 5bd9b45 (working tree, 2026-12-05) (handler.ts 960
lines, locks.ts 154 lines, repositories.ts `locks` block lines 226-293). Move the line numbers in
the spec headers if those files change.

## Machines

| Machine                                                                                                                                                                             | Code it models                                                                                                                                                                                                                                          | Properties (invariants unless noted)                                                                                                                                                                                                                                                                                                                       | Result                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LockStore.tla`: a lock's life in the store (create, refresh, UNLOCK, expiry, purge, removeTree)                                                                                    | `packages/webdav/src/locks.ts:57-66`, `packages/laws/src/locks.bend:43-70`, `apps/api/src/locks.ts:23-61`, `packages/database/src/repositories.ts:226-293`, handler `lock`/`unlock` (`handler.ts:804-905`)                                              | `NoConflictingLocks` (PRD s13 Phase 5: "conflicting locks never exist at once", checked against an independent RFC 4918 s6.1/s7.4 statement), `TokensUnique`, `CoveringMatchesLaw` (SQL `covering` = law `covers`), `NoResurrection` (action property: refresh never revives an expired lock), `ASSUME` that the SQL conflict clause = `lock_covers_exact` | PASS, 202,118 distinct states, depth 14, 7 s                                                                                                      |
| `RequestRaces.tla`: concurrent PUT / MKCOL / DELETE / MOVE / LOCK / UNLOCK / refresh against the lock store and the storage backend; a request is check, act, cleanup, not one step | `handler.ts:432-448` (`checkLocks`), `:505-537` (put), `:539-555` (mkcol), `:557-581` (remove, `removeTree` at `:579`), `:583-624` (transfer, `removeTree` at `:622`), `:804-891` (lock), `packages/core/src/storage.ts` (`WriteOptions.ifAbsent` only) | `NoWriteWithoutToken` (PRD s13 Phase 5, first half), `NoConflictingLocks`, `GrantedLockKept`, `IfMatchPutHolds`, `IfNoneMatchPutHolds`, `TreeShape`, `NoOrphanLock`, `RefusedLockChangesNothing`                                                                                                                                                           | Serialized requests (`Serial = TRUE`): all pass, 16,823,837 distinct states, depth 25, 205 s. Interleaved (the real runtime): five findings below |
| `ObjectStoreMove.tla`: MOVE of a collection on R2/S3 with the journal and the resume path, with a failure after any driver call and other clients between request and retry         | `packages/storage/src/object-store.ts:155-175` (journal), `:597-724` (`transfer`), `packages/laws/src/transfer.bend:165` (`resume_move`), `handler.ts:583-624`, tests `move-recovery.test.ts`, `fault-recovery.test.ts`                                 | `NeverInNeither`, `CompletedMoveIsClean`, `EditsSurviveRetry`, `DeletesSurviveRetry`                                                                                                                                                                                                                                                                       | PASS without interference; two findings with one client editing or deleting between failure and retry                                             |

Results of the last full run (also in `RESULTS.txt`):

```
config | expectation | TLC verdict | distinct states | depth | wall time (2 workers, shared 4-core box)
LockStore.cfg                            | pass      | No error has been found.                   |       202118 |  14 |    7s
m1a_no_below_clause.cfg                  | violated  | Invariant NoConflictingLocks               |           48 |   4 |    1s
m1b_nonatomic_create.cfg                 | violated  | Invariant NoConflictingLocks               |         5904 |   5 |    2s
m1c_refresh_no_expiry_guard.cfg          | violated  | Action property NoResurrection             |         3147 |   6 |    2s
m1d_covering_ignores_depth.cfg           | violated  | Invariant CoveringMatchesLaw               |           13 |   3 |    1s
m1e_shared_vs_exclusive_allowed.cfg      | violated  | Invariant NoConflictingLocks               |           52 |   4 |    2s
m1f_token_reuse.cfg                      | violated  | Invariant TokensUnique                     |           44 |   4 |    1s
ObjectStoreMove.cfg                      | pass      | No error has been found.                   |           74 |  14 |    1s
ObjectStoreMove_edit.cfg                 | FINDING   | Invariant EditsSurviveRetry                |          207 |  13 |    1s
ObjectStoreMove_delete.cfg               | FINDING   | Invariant DeletesSurviveRetry              |          214 |  13 |    2s
m3a_copy_lost.cfg                        | violated  | Invariant NeverInNeither                   |           18 |   8 |    1s
m3b_journal_kept.cfg                     | violated  | Invariant CompletedMoveIsClean             |           61 |  11 |    1s
m3c_no_journal_guard.cfg                 | violated  | Invariant DeletesSurviveRetry              |           61 |  10 |    1s
fix3_resume_skips_held.cfg               | pass-fix  | No error has been found.                   |          210 |  13 |    1s
fix3_resume_skips_held_deletes.cfg       | still-FINDING | Invariant DeletesSurviveRetry              |          208 |  14 |    1s
RequestRaces.cfg                         | pass      | No error has been found.                   |     16823837 |  25 |  205s
ok_no_orphan_after_delete.cfg            | pass      | No error has been found.                   |      2122389 |  20 |   25s
race_write_lock.cfg                      | FINDING   | Invariant NoWriteWithoutToken              |        17261 |   8 |    2s
race_lost_lock.cfg                       | FINDING   | Invariant GrantedLockKept                  |        22207 |   9 |    3s
race_if_match.cfg                        | FINDING   | Invariant IfMatchPutHolds                  |         1046 |   8 |    1s
race_if_none_match.cfg                   | FINDING   | Invariant IfNoneMatchPutHolds              |        37963 |  12 |    3s
orphan_move_overwrite.cfg                | FINDING   | Invariant NoOrphanLock                     |       178871 |  12 |    5s
orphan_cleanup_failure.cfg               | FINDING   | Invariant NoOrphanLock                     |         4297 |   8 |    2s
info_refused_lock.cfg                    | FINDING   | Invariant RefusedLockChangesNothing        |       736970 |  13 |   10s
fix_lost_lock.cfg                        | pass-fix  | No error has been found.                   |      4908368 |  20 |   57s
fix_if_none_match.cfg                    | pass-fix  | No error has been found.                   |        81264 |  19 |    4s
fix_orphan_move_overwrite.cfg            | pass-fix  | No error has been found.                   |      1116563 |  20 |   17s
m2a_put_skips_parent_lock.cfg            | violated  | Invariant NoWriteWithoutToken              |       213123 |  12 |    6s
m2b_delete_skips_member_locks.cfg        | violated  | Invariant NoWriteWithoutToken              |         2258 |   7 |    2s
m2c_move_skips_destination.cfg           | violated  | Invariant NoWriteWithoutToken              |         2264 |   8 |    2s
m2d_check_ignores_locks.cfg              | violated  | Invariant NoWriteWithoutToken              |         3032 |   8 |    3s
m2e_lock_ignores_conflicts.cfg           | violated  | Invariant NoConflictingLocks               |         1104 |   8 |    2s
m2f_put_ignores_preconditions.cfg        | violated  | Invariant IfNoneMatchPutHolds              |           44 |   5 |    1s
m2g_cleanup_noop.cfg                     | violated  | Invariant NoOrphanLock                     |         7980 |   9 |    2s
m2h_put_without_parent_check.cfg         | violated  | Invariant TreeShape                        |          626 |   9 |    2s
m2i_lock_skips_conflict_check.cfg        | violated  | Invariant RefusedLockChangesNothing        |       284924 |  13 |    6s
```

The depth of a violated run is the depth when TLC stopped; the counterexample is the shortest one (breadth-first).

## Findings

Each trace is the shortest one TLC printed, turned into requests, then replayed against the real
handler (`createWebDavHandler` with the memory storage and memory lock store, scripts in
`formal/webdav/replays/`, run with `bun run <file>` from the repo root; they import the sources by
absolute path and change nothing) or, for F5, against `createObjectStoreStorage`
on the memory driver. The SQL lock store has the same statement-level atomicity as the memory
store's synchronous methods, and the handler code between the steps is identical, so the
replays exercise the same ordering as production.

### F1. REAL BUG (race): a write passes the lock check, then lands under a lock granted after the check

Property `NoWriteWithoutToken` (PRD s13 Phase 5: "a write to a locked resource without its token fails").
Machine: `RequestRaces`, config `race_write_lock.cfg`, shortest trace 6 steps.

1. Client A sends `DELETE /A` (no lock exists). `checkLocks` reads the lock store: nothing blocks.
2. Client B sends `LOCK /A` (Depth 0, exclusive) and gets 200 and a token.
3. A's request reaches `storage.remove(/A)` (`handler.ts:577`) and deletes the collection B just locked, without B's token.

Code check: `put` (`:505-537`), `mkcol`, `remove`, `transfer` all call `checkLocks` and then the storage
with no re-check; the lock store (D1) and the storage backend (Durable Object / R2) share no
transaction. For PUT the window is the whole upload: `storage.write(path, limited.body, ...)`
(`:527`) consumes the request body after the check. Replay: PUT of a file with a slow body, LOCK
`/f` granted with 200 while the body is in flight, PUT finishes with 204 and the locked file holds
the unlocked client's bytes.

Fix: no cheap one without a cross-store transaction. Options: re-run `checkLocks` after the body is
received and just before commit (shrinks the window to the storage call); or have the Durable
Object adapters take the lock decision (store the locks in the same DO as the entries); or accept
and document "locks are checked at request start". RFC 9110 s13.2 says preconditions are
evaluated just before the action; RFC 4918 does not require lock checks to be atomic with the write.
Severity: moderate for large uploads, tiny for small requests.

**Fixed where a lock exists; narrowed where none does.** A request that a lock covers (and whose
token it submits) holds `LockStore.guard` until it ends, upload included: a further lock over its
paths, a shared one beside the one it holds included, answers 423 meanwhile. A request that no
lock covers writes no guard (D1's Free plan counts every row written), so a first lock granted
between its read of the locks and its write is not stopped. Tests:
`packages/webdav/src/lock-races.test.ts` (F1 and "writes no lock rows"), `lockStoreContract` for
the memory and SQL stores.

### F2. REAL BUG (race): `If-None-Match: *` and `If-Match` on PUT are check-then-write

Properties `IfNoneMatchPutHolds`, `IfMatchPutHolds`. Configs `race_if_none_match.cfg` (about 10 steps),
`race_if_match.cfg` (about 7 steps).

1. Two clients send `PUT /f` with `If-Match: "v0"` (or `If-None-Match: *` on a missing file).
2. Both requests `stat` the file (`handler.ts:510`) and evaluate the header against that snapshot (`:513`).
3. Both call `storage.write` (`:527`); the second overwrites the first. Replay: two create-only PUTs
   answer 201 and 204 and the file holds the second client's bytes. The first client was told it
   created the file and its data is gone, which is the lost update the header exists to prevent.

The storage port already has `WriteOptions.ifAbsent` (used by LOCK at `:870`), and
`fix_if_none_match.cfg` shows TLC passing when PUT passes it for `If-None-Match: *`. `If-Match` has
no storage primitive (no compare-and-set on the etag), so fixing it needs a new option
(`ifMatch: etag`) in `StorageBackend.write`, decided inside each adapter's transaction. The PRD
lists "Conflict checks for concurrent writes" under Core Requirements (prd.md s5, line 334); `add-phase-1-core` design
defers them "to the WebDAV phases" (design.md:32, :345).

### F3. REAL BUG (narrow race): `removeTree` after DELETE/MOVE deletes a lock granted in between

Property `GrantedLockKept`. Config `race_lost_lock.cfg`, about 9 steps.

1. Client A: `DELETE /g`; `storage.remove` succeeds (`handler.ts:577`).
2. Client B: `LOCK /g`: the URL is unmapped, so the handler creates an empty file and grants a
   lock; B gets 201 and a token.
3. Client A continues: `locks.removeTree(/g)` (`:579`) deletes every lock rooted at `/g`, including B's.

Replay (storage.remove held for one tick): LOCK answers 201 with a token, DELETE 204, then `PUT /g`
without a token answers 204, not 423: B holds a token for a lock that no longer exists. `MOVE`
has the same shape for its source (`:622`). Window: one D1 round trip. Fix: `removeTree` should
only remove locks granted before the storage call (`fix_lost_lock.cfg` passes with a token
snapshot; in SQL, a `created_at` column compared with a timestamp taken before the storage call).

**Fixed.** DELETE and MOVE remove the tokens of the locks they saw (`LockStore.removeMany`), not
the whole tree, so a lock granted meanwhile survives. Tests: F3 in
`lock-races.test.ts`, with a store that guards nothing.

### F4. REAL BUG (minor): MOVE or COPY over an existing destination leaves the locks under the replaced destination

Property `NoOrphanLock` (every unexpired lock is rooted at a resource that exists). Config
`orphan_move_overwrite.cfg`, serialized requests, about 11 steps; `fix_orphan_move_overwrite.cfg` passes.

1. `/B/x` exists and is locked (Depth 0). `/A` is a folder without `x`.
2. `MOVE /A` to `/B`, `Overwrite: T`, `If: </dav/B/x> (<token>)` (the destination's lock token is
   required by `checks`, `handler.ts:603-607`). It answers 204 and `/B/x` is gone.
3. The lock on `/B/x` is still in the table: `transfer` calls `removeTree` only for the source of a
   MOVE (`:622`), never for the replaced destination. Replay: `PUT /B/x` without a token answers
   423 although no resource and no `lockdiscovery` shows the lock; it clears at expiry (at most
   `maxLockTimeout`, default 3600 s) or when the holder sends UNLOCK.

RFC 4918 treats Overwrite: T as a DELETE of the destination first (s9.8.5, s9.9.3 as I recall them;
the RFC text was not reachable offline), and a DELETE removes the locks of what it deletes. Fix: for
`overwrite` that replaced something (`result.value.replaced`), also `removeTree(to)`.

**Fixed.** A MOVE or COPY that replaced the destination removes the seen locks under it. Tests:
F4 in `lock-races.test.ts`.

### F5. REAL BUG (design gap, needs a failed MOVE first): the resume path of a collection MOVE overwrites edits and resurrects deletions at the destination

Properties `EditsSurviveRetry`, `DeletesSurviveRetry`. Configs `ObjectStoreMove_edit.cfg` (12
steps), `ObjectStoreMove_delete.cfg`.

1. `MOVE /src` to `/dst` on an R2/S3 mount: all keys are copied, the journal is written, then removing
   the source keys fails (503). The destination holds the whole tree, the source still holds the
   keys not yet removed. Locks are kept (`handler.ts:622` runs only on success).
2. Another client sees a complete `/dst`, edits `dst/a` and deletes `dst/b`.
3. The first client retries `MOVE /src` to `/dst` (Overwrite: T, the default). `resumeMove`
   (`object-store.ts:632`) finds the journal and copies every remaining source key over the
   destination unconditionally (`:645`, `driver.copy(key, target)`), then removes the source.
   `dst/a` is back to the old bytes and `dst/b` is back.

Replay with the real adapter on the memory driver (`resume-clobbers-edit.ts`): after the retry
`dst/a = A-original` and `dst/b = B-original`. Both properties pass when no client touches `dst`
between failure and retry (`ObjectStoreMove.cfg`), which is what `move-recovery.test.ts` tests.
`fix3_resume_skips_held` (copy only keys the destination lacks) removes the lost edit, but not the
resurrected deletion: the journal would have to record which keys were already copied, or the
resume should only remove the remaining source keys and copy only keys that were added to the
source after the journal was written. Probability: needs a storage failure at the right moment and
a second writer, so rare; consequence: silent data loss.

### Not defects (classified)

- **R1. A refused LOCK can leave the empty file it created** (`info_refused_lock.cfg`, `RefusedLockChangesNothing`).
  The handler writes the empty resource, then `store.create` can refuse because a lock arrived in
  between. ACCEPTED: the refusing lock covers that URL, and RFC 4918 s7.3 says a LOCK on an unmapped
  URL creates an empty resource. The property is kept as informational.
- **R2. A failed `removeTree` leaves a lock on a deleted path** (`orphan_cleanup_failure.cfg`). If D1
  fails after `storage.remove` succeeded, the handler throws (only `BackendUnavailable` is caught,
  `handler.ts:909`), the client sees 500 for a DELETE that happened, and the lock stays until
  expiry. ACCEPTED: self-healing within `maxLockTimeout` (3600 s); it needs a D1 fault.
  Reordering is worse (a lock removed for a delete that then fails).
- **R3. Shared locks need every covering token** (not modeled, `handler.ts:439`: `held.find(lock => !tokens.has(lock.token))`).
  Replay: with two shared locks on `/f`, a PUT with only the first holder's token answers 423. The
  tables in `lock-protection-cases.ts` do not cover shared locks. OPEN QUESTION: I could not read RFC
  4918 s7 offline to say whether one token among several shared locks suffices; decide before
  advertising shared locks to clients that rely on them.
- **R4. Tokens are collected from the whole If header, `Not` included, for any resource** (`handler.ts:415`). Matches RFC 4918 s10.4.1 as the code comment cites it; a client that knows
  another client's token (`lockdiscovery` shows it to every credential that may lock,
  `handler.ts:385`) can use it. Single-owner deployment, out of scope here.

## Mutation checks

Every property above was shown to fail on a broken copy of its guard (`mutants/`). `run-all.sh`
re-runs them; each must print `violated`.

| Mutant                            | Guard removed or weakened                                            | Property that fails         |
| --------------------------------- | -------------------------------------------------------------------- | --------------------------- |
| `m1a_no_below_clause`             | conflict test ignores a new Depth-infinity lock above existing locks | `NoConflictingLocks`        |
| `m1b_nonatomic_create`            | conflict check and insert are two statements                         | `NoConflictingLocks`        |
| `m1c_refresh_no_expiry_guard`     | refresh without `expires_at > now`                                   | `NoResurrection`            |
| `m1d_covering_ignores_depth`      | `covering` ignores `depth = infinity` of ancestors                   | `CoveringMatchesLaw`        |
| `m1e_shared_vs_exclusive_allowed` | shared vs exclusive no longer conflicts                              | `NoConflictingLocks`        |
| `m1f_token_reuse`                 | token counter not advanced                                           | `TokensUnique`              |
| `m2a_put_skips_parent_lock`       | PUT of a new member skips the parent's lock                          | `NoWriteWithoutToken`       |
| `m2b_delete_skips_member_locks`   | DELETE does not look at locks under the collection                   | `NoWriteWithoutToken`       |
| `m2c_move_skips_destination`      | MOVE does not check destination locks                                | `NoWriteWithoutToken`       |
| `m2d_check_ignores_locks`         | `checkLocks` always passes                                           | `NoWriteWithoutToken`       |
| `m2e_lock_ignores_conflicts`      | LOCK skips both conflict guards                                      | `NoConflictingLocks`        |
| `m2f_put_ignores_preconditions`   | PUT ignores If-Match / If-None-Match                                 | `IfNoneMatchPutHolds`       |
| `m2g_cleanup_noop`                | DELETE does not `removeTree`                                         | `NoOrphanLock`              |
| `m2h_put_without_parent_check`    | PUT without parent existence check                                   | `TreeShape`                 |
| `m2i_lock_skips_conflict_check`   | LOCK without the pre-check                                           | `RefusedLockChangesNothing` |
| `m3a_copy_lost`                   | copy step does not copy                                              | `NeverInNeither`            |
| `m3b_journal_kept`                | journal not dropped at the end                                       | `CompletedMoveIsClean`      |
| `m3c_no_journal_guard`            | resume without checking the journal                                  | `DeletesSurviveRetry`       |

`GrantedLockKept`, `NoWriteWithoutToken`, `IfMatchPutHolds`, `IfNoneMatchPutHolds`, `NoOrphanLock`,
`EditsSurviveRetry` and `DeletesSurviveRetry` also fail on the unmodified design under interleaving
(findings above), and pass on the `fix_*` variants, so they are not vacuous. `EditsSurviveRetry` and
`DeletesSurviveRetry` pass in `ObjectStoreMove.cfg`.

## What these models do not prove

- Bounds: 2 clients, 2 requests each, 5 paths (`Root`, two folders, one file in each), TTL 2 ticks,
  3 tokens, Depth only 0 and infinity, exclusive locks in `RequestRaces` (shared locks only in
  `LockStore`). A pass is a pass for that scope, not for any tree depth, three clients or longer
  request sequences.
- The If header is reduced to "the client submits a subset of the tokens it holds". The parser
  (`parseIfHeader`), tagged lists, ETag conditions inside lists and the proven `if_state_exact`
  and `lock_gate_in_order` laws are not re-modeled; submitting an expired token gives 412 in the code,
  which only aborts a request and cannot create a violation.
- Request bodies, COPY, dead properties, authorization (`mayLock`, scoped keys) and Depth headers on
  DELETE/COPY are abstracted away. COPY shares the lock checks of MOVE's destination and never removes
  locks, so F4 applies to it; a COPY that fails part-way on R2/S3 leaves a partial destination
  (`object-store.ts:704-711` rolls back only on `name-refused`); retry with Overwrite: T replaces it.
  I did not model that state machine; it follows the PRD s5 recovery-by-retry strategy.
- The clock: each request reads `now()` at several points (`handler.ts` calls it per read) and
  Workers isolates have independent clocks. The model has one global clock. A stale `now` makes
  refresh succeed on a lock that has just expired (`LockStore` mutant `m1c` shows what happens if
  that guard goes). Not modeled: skewed clocks between isolates.
- A PUT is one atomic storage step in the model although the body streams; this makes F1 and F2
  look smaller than they are for large uploads.
- The storage backends' internal atomicity is assumed from `storage-contract.ts` ("at once"
  tests); the Durable Object SQL transactions and R2/S3 behaviour are not modeled.
- TLC checks the TLA+ model, not the TypeScript. The replays in `replays/` show the handler and the
  adapter behave as the traces say for the three race findings, the phantom lock and F5, using the
  memory lock store and memory storage; I did not run them against D1, a Durable Object or R2.
