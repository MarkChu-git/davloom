# Identity and access: TLA+ models

Six small TLA+ models of the implicit state machines in owner registration, sessions and step-up,
API Keys, the attempt lock and the audit trail. They were written against commit `d519445`
(2026-12-05). If `packages/auth`, `packages/core/src/{instance,archive,audit}.ts`,
`packages/database/src/{archive,repositories}.ts` or `apps/api/src/{app,verification}.ts` change
after that commit, recheck the models (each `.tla` header names the lines it describes).

Tool: TLC 2.19 (`tla2tools.jar`; set `TLA2TOOLS` to its path, default is the scratchpad copy).
All runs use 2 workers and finish in under 25 s.

```
python3 formal/auth/check_all.py                       # every config, compares with the expected verdict
python3 formal/auth/mutants/mutate.py                  # every mutant must be KILLED (TLC reports the violation)
formal/auth/run.sh formal/auth KeyScope.tla KeyScope.cfg   # one run, with the counterexample trace
```

`*.cfg` files named after a finding (`Registration_crash`, `KeyScope`, `KeyUse_local`, `StepUp_exec`,
`StepUp_stale`, `Registration_orphan`, `Audit_faults_complete`, `Attempts_nonatomic`) are expected to
FAIL: they replay the counterexample. `*_atomic`, `*_fixed`, `*_fixexec` are the same model with a
proposed fix switched on, and pass.

## Machines, code, properties, results

| Machine                                                                                               | Code modelled                                                                                                                                                                                      | Properties (invariant unless noted)                                                                                                                           | TLC result (states generated / distinct, depth, s)                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Registration.tla`: owner slot open -> closed once; registration x registration x import, setup token | `instance.ts:289-377` registerOwner; `identity.ts:64-100`; Better Auth `sign-up.mjs:223,241`; `archive.ts:313-385` importInstance; `database/archive.ts` write; trigger `0005_accounts.sql`        | OneOwner, ClosedForever (action property), TokenGuard, HonestAnswer, Exclusive (registration and import never both leave records), NoAdoption, OwnerCanSignIn | `Registration`, `_token`, `_token_noimp`, `_orphan_regonly`: PASS (786/339 d14 1 s; 370/168; 518/248; 108/66). `_crash`: **OwnerCanSignIn violated**, 5 states. `_orphan`: **NoAdoption violated**, 6 states |
| `KeyScope.tla`: key limited to Mount names vs createKey, removeMount, renameMount, createMount        | `instance.ts:482-533` createKey, `:735-765` ensureNoKeyLimitedTo/renameMount/removeMount, `:720` createMount, `repositories.ts` mounts.*                                                           | NoForeignReach, NoDanglingScope                                                                                                                               | `KeyScope`: **NoForeignReach violated**, 7 states (209/123). `KeyScope_atomic` (check and write as one step): PASS (53/31)                                                                                   |
| `KeyUse.tla`: key valid -> expired/revoked vs the 30 s credential cache of two isolates               | `app.ts:239` TTL, `:403-440` credentialOf, `:768-775` revoke + clear; `instance.ts:833-859` verifyApiKey                                                                                           | RevokeBound (a request starting > TTL after revoke is never accepted), ExpiryBound, LocalRevokeImmediate                                                      | `KeyUse`: PASS (3.8M/1.5M, d18, 21 s). `KeyUse_local`: **LocalRevokeImmediate violated**, 8 states. `KeyUse_fixed` (generation counter): PASS                                                                |
| `StepUp.tla`: session life, `verifiedAt`, gate-then-handler, password change                          | `identity.ts:104-153` sessionUser/reverify; `instance.ts:376-410` requireUser/isFresh/requireVerified; `app.ts:388-397` authed, `:509-520` refuseUnverified, `:619-628` hook; `account.ts:129-130` | FreshAtCheck, SessionAliveAtAct, FreshAtExecution, NoStaleSessionAfterPasswordChange                                                                          | `StepUp`, `_revoking`, `_fixexec`: PASS (10226/3962 d13; 4846/2074; 8064/3050). `_exec`: **FreshAtExecution violated**, 5 states. `_stale`: **NoStaleSessionAfterPasswordChange violated**, 4 states         |
| `Attempts.tla`: the five-wrong-attempts lock                                                          | `attempts.ts:31-53`; callers `identity.ts:131,148`, `auth.ts:200,209`                                                                                                                              | AtMostMaxPerWindow, LockNotExtended, LockLifts                                                                                                                | `Attempts`: PASS (35654/13082, d17, 3 s). `_nonatomic` (read then write): **AtMostMaxPerWindow violated**, 8 states                                                                                          |
| `Audit.tla`: action commit, then audit write                                                          | `app.ts:524-547` authRoute, `:736-751` and the other `Effect.tap(... audit)`, `audit.ts:92-110` recordAudit                                                                                        | NoPhantomAudit, AtMostOnce, CommittedIsAudited                                                                                                                | `Audit`: PASS. `_faults`: PASS for the first two. `_faults_complete`: **CommittedIsAudited violated**, 5 states (accepted)                                                                                   |

## Mutation checks (`mutants/`, 27 mutants, all killed)

Each mutant is a copy of a spec with one guard removed or weakened; TLC must report the property
named in the table (`mutants/mutants.table.py`). They prove the properties are not vacuous.

| Property                          | Mutants that break it                                                             |
| --------------------------------- | --------------------------------------------------------------------------------- |
| OneOwner, HonestAnswer, Exclusive | `Registration_NoTrigger_*` (migration 0005 trigger removed on sign-up and import) |
| ClosedForever                     | `Registration_Reopen_ClosedForever`                                               |
| TokenGuard                        | `Registration_ImportSkipsToken`, `Registration_RegisterSkipsToken`                |
| NoAdoption                        | `Registration_NoOrphanDrop` (registration's cleanup removed)                      |
| HonestAnswer                      | `Registration_LyingAnswer`                                                        |
| OwnerCanSignIn                    | `Registration_ImportWritesNoLogin`                                                |
| NoForeignReach / NoDanglingScope  | `KeyScope_NoMountInUse`, `_NoExistsCheckOnCreate_*`, `_RenameIgnoresKeys`         |
| RevokeBound                       | `KeyUse_SlidingTTL` (a hit extends the entry), `KeyUse_TTLFromSetTime`            |
| ExpiryBound                       | `KeyUse_NoExpiryCheck`                                                            |
| LocalRevokeImmediate              | `KeyUse_NeverClearsLocal_FixedModel`                                              |
| FreshAtCheck                      | `StepUp_GateDoesNotCheckFresh`                                                    |
| SessionAliveAtAct                 | `StepUp_HandlerDoesNotReadSession`                                                |
| NoStaleSessionAfterPasswordChange | `StepUp_RevokeOthersDoesNothing`                                                  |
| FreshAtExecution                  | `StepUp_FixedHandlerStillStale` (and the real model itself fails it)              |
| AtMostMaxPerWindow                | `Attempts_ReadThenWrite`, `Attempts_OffByOne`                                     |
| LockNotExtended                   | `Attempts_LockedAttemptsExtendLock`                                               |
| LockLifts                         | `Attempts_LockNeverLifts`                                                         |
| NoPhantomAudit, AtMostOnce        | `Audit_AuditBeforeAction`, `Audit_AuditedTwice`                                   |

## Findings, each traced in the real code

Scratch repros are in `repro/` (they import the real source by absolute path; run with `bun <file>`; none
touches the repository).

### F1. REAL BUG (fault-conditioned): a half-created owner closes the instance for good

Model: `Registration_crash`. Steps: (1) `POST /api/registration` passes the count and token checks.
(2) Better Auth's sign-up inserts the `user` row (`sign-up.mjs:223`). (3) Its next statement, the
`account` row with the password hash (`sign-up.mjs:241`), fails or the process dies. The drizzle adapter is built
without `transaction` (`@better-auth/drizzle-adapter` `config.transaction ?? false`; `auth.ts` passes none), and D1
has no multi-statement transaction on this path, so nothing rolls the user back. (4) `identity.ts:95` sees `countUsers() > 0` and
answers `closed` (HTTP 409 `registration_closed`). (5) The owner retries: 409 again. Sign-in: 401, since no password exists.
Import needs zero users, so it is closed too. No route repairs this; only hand-edited SQL does.
`repro/half-owner.ts` shows it on the real code (a trigger aborts the first `account` insert as the stand-in for a D1 error):
`1st answer {"ok":false,"refusal":"closed"}`, `user rows: 1, account rows: 0`, retry `closed`, sign-in `401`.
Fixed: `Identity.registerOwner` removes a user that has no account row before it checks for an owner and after a failed
sign-up, and `users.count` counts only users with an account, so the retry succeeds and the real error is reported instead of
`closed`. The test is `registerOwner when the credential cannot be written` in `packages/auth/src/identity.test.ts`.

### F2. REAL BUG (race between two admin requests): a key can end up reaching a Mount it was not made for

Model: `KeyScope` (7-step trace). Steps: Mount `photos` exists. Request A `POST /api/keys {paths:["/photos"]}`
and request B `DELETE /api/mounts/<photos>` run at once (two tabs, or a script). B reads the Mount's name; A reads the Mount
list (the name exists); B lists the keys (none limit to `photos`); A inserts the key; B deletes the Mount. The key now names a
Mount that does not exist. When the owner later creates a new Mount `photos`, `createMount` does not look at keys, and the old
key reaches it. `instance.ts:503-504` states this is the harm the existence check is there to prevent. The same pair of checks
race with `renameMount`. Both calls need a fresh step-up, so this is a harm to the honest owner, not an escalation by an outsider.
`repro/keyscope-race.ts` runs the real `createKey`, `removeMount`, `createMount` with in-memory Ports and random 0-2 ms IO delays:
135 of 400 runs end with the key created, the Mount removed and the key reaching the new foreign Mount.
Fix (not applied): make the check and the write one statement (`KeyScope_atomic` passes), for example
`DELETE FROM mounts WHERE id = ? AND NOT EXISTS (SELECT 1 FROM apikey WHERE metadata LIKE ...)`, or re-check after the
write and undo it; and have `createKey` re-read the Mounts after `createApiKey` and revoke the key if a name vanished.

### F3. ACCEPTED (documented in code): revocation lag and a stale refill in the revoking isolate

`KeyUse` proves RevokeBound: a request that starts later than `CREDENTIAL_TTL_MS` (30 s) after a revoke or an expiry is never
accepted, in any isolate, and a cache hit does not extend its entry. The comment at `app.ts:237-238` and the 30 s cache in
`docs/deployment/cloudflare.md:15` state the lag. `credentials.clear()` (`app.ts:772`) only reaches the isolate that handled
the DELETE. A weaker, local property fails (`KeyUse_local`, 8 steps): a request that read the key before the revoke
fills the cache after `clear()`, so the revoking isolate keeps accepting the key until that request's start + 30 s. Still within the
bound. Fix if wanted: a generation counter bumped by `clear()` that `set` checks (`KeyUse_fixed` passes).

### F4. DESIGN CALL for the owner: password change leaves every other session alive

`StepUp_stale` (4 steps). The Dashboard sends `revokeOtherSessions: false` (`apps/web/src/features/api/account.ts:129-130`, pinned
by `SettingsPage.test.tsx:258`); Better Auth then keeps all sessions (`update-user.mjs:174-176`). After a password change a
stolen session cookie stays valid for everything that needs no step-up (reads, creating Mounts, uploads that only create
files), until its own expiry. `StepUp_revoking` (revoke others and issue a new session) passes. PRD §6 does not say; per
CLAUDE.md this is the owner's call, so it is listed, not changed.

### F5. ACCEPTED: the 5-minute window bounds when a step-up request arrives, not when it takes effect

`StepUp_exec` (5 steps). `refuseUnverified` runs in `onBeforeHandle` (`app.ts:619`); `bodyOf` reads the body in the handler
afterwards, and `authed` (`app.ts:388`) only re-checks that a session exists, not freshness. A client that sends the body slowly
completes the action after the window. It gains nothing beyond what the session could do at arrival; no code bounds the delay but the
server's request limits. The model `SessionAliveAtAct` shows the re-read does protect against a session ended in between.

### F6. REAL (minor): a username change needs step-up but leaves no audit event

`repro/audit-coverage.ts` runs the real `authAuditEntry` over `AUTH_ACTIONS`. `POST /api/auth/update-user` with `username` or
`displayUsername` is classified `credential` by `updateUserEffect` (`verification.ts`), yet `AUTH_CHANGES` (`app.ts:263`) has no entry
for it, so a successful change of the sign-in name writes nothing. Also unaudited: `/two-factor/enable`, `/two-factor/get-totp-uri` (reveals the
TOTP secret, step-up), `/two-factor/verify-backup-code` with a session. A valid code posted to `/two-factor/verify-totp` by an already
signed-in user whose two-step verification is already on is recorded as "two-factor enabled" (`authAuditEntry`, `isSecondStep` false branch).
Everything else that is `credential` or `destroy` is audited once per success. Audit failures are swallowed by design (`audit.ts:92-94`), so
`CommittedIsAudited` fails under faults: accepted, written in the code.

### F7. REAL (hardening, low): key metadata that is valid JSON but not an object fails open

`repro/key-metadata.ts`, against the real `verifyApiKey`: metadata `5`, `true`, `[]` and `["/files"]` give
`{access:"read-only", scope:null}`, a read-only key for every Mount, while the doc comment on `keyScope`
(`instance.ts:448-452`) says unreadable metadata must reach nothing. Text that is not JSON, and a non-list `paths`, are refused correctly.
Reachable only by writing the `apikey` row directly (Better Auth's key routes are blocked by `AUTH_ACTIONS`) or by importing an
export the owner made. Fix: treat a non-object, non-null parse as `"broken"`.

### F8. Observations, not bugs now

- Registration drops records that exist before the owner (`instance.ts:336-342`); import does not (`Registration_orphan`, 6 steps).
  No current path creates such a record before an owner (an import with no user is refused, and imports are atomic), so this is unreachable
  today. Registration x import and registration x registration are safe: the `user_single_owner` trigger decides (all `Registration*` PASS).
- `/api/verify` with a correct password and no code consumes an attempt without clearing it (`identity.ts:131-140`); the Dashboard never sends
  that (`StepUpDialog.tsx:62`), a script could lock itself.
- Failed sign-ins are audited (`authAuditEntry`), so an unauthenticated caller writes one D1 row per attempt, up to the per-address limit of
  10 a minute. Not run; against the 100,000 writes a day quota that `app.ts` says it protects.
- The export key: `exportInstance` makes a new random key per call, returns it once, and stores nothing, so there is no state to model.
  Import closes registration atomically with the same trigger.

## What these models do not prove

- They are bounded: 1-2 registrations, 1 import, 3 key requests, ticks 0-6, MAX=2/LOCK=3 for the lock. A pass covers those bounds only;
  the properties are structural (no counting that grows with the bound), but this is argued, not proven.
- Better Auth, Elysia, D1 and Bun SQLite are black boxes at the granularity of the awaits named in each header. Real time and
  isolate clocks are ticks; clock skew between isolates (`isFresh` needs `verifiedAt <= now`, so an isolate whose clock lags rejects a
  just-granted verification) is not modelled.
- Not covered: passkey sign-in and its deletion of the earlier session (`auth.ts:214-232`), the two-step enrolment flow, Better Auth's
  rate-limit rules and per-address sign-in guessing (the only limit on password sign-in), `DAVLOOM_TRUSTED_PROXIES`, the Dashboard's own
  request retries, WebDAV authorisation after the credential (packages/laws, other agents), and the `credentials`/`namespace` caches' memory bound.
- `KeyScope` models a Mount's name only; retargeting a Mount (same name, other backend) keeps its keys by design and is not a property here.
