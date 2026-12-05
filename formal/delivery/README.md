# Delivery and decision logic: TLA+ models

Scope: `.github/workflows`, `.github/rulesets`, the deploy path (D1 migrations, then `wrangler deploy`),
the merge procedure for stacked pull requests in `CLAUDE.md`, and `packages/laws`. Checked with TLC 2.19
at repository commit `c9dec34` (2026-12-05). Nothing outside `formal/delivery/` was changed.

Run everything (about 1 minute, plus 2.5 minutes with `SLOW=1`):

```bash
formal/delivery/run-all.sh                      # one line per configuration and mutant
SLOW=1 formal/delivery/run-all.sh               # also the full StackMerge state space
formal/delivery/run.sh Deploy Deploy_rerun | formal/delivery/condense.py   # one run, short trace
python3 -I formal/delivery/mutants/generate.py  # rewrites the mutant specs from the base specs
```

`TLA2TOOLS=<path to tla2tools.jar>` overrides the jar path. `generate.py` stops if the text a mutant
replaces is gone from the base spec, so a mutant cannot silently stop mutating.

## Machines, properties, results

State counts of VIOLATED runs vary by a few percent between runs (parallel search stops at the first error);
PASS counts are exact. The depth of a VIOLATED run is where TLC stopped, which with one worker is the shortest
trace. "PASS" means the property holds in every state of the bounded model. "VIOLATED" is an expected finding
(classified below) or, for `mutants/`, proof that the property is not vacuous.

| Machine                                                                 | Spec / config                                                                                                   | Property                                                                                                                                   | TLC result (states generated / distinct, depth, time)         |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| 1 Deploy (migrate, deploy, smoke; schema vs code skew)                  | `Deploy.tla` / `Deploy.cfg` (N=4 pushes, additive migrations, secrets may be absent)                            | `TypeOK`, `Compat` (new code finds its schema, old code tolerates newer schema), `NoMidDeployCancel`, `DrainedMeansLatest`, `MonotoneLive` | PASS, 2,588 / 753, depth 25, 2 s                              |
|                                                                         | `Deploy_breaking.cfg` (migration 1 is destructive)                                                              | `OldCodeToleratesSchema`                                                                                                                   | VIOLATED, 276 / 112, depth 11 (finding D1)                    |
|                                                                         | `Deploy_rerun.cfg` (UI re-run of an older run)                                                                  | `MonotoneLive`                                                                                                                             | VIOLATED, 5,287 / 1,363, depth 14 (finding D2)                |
|                                                                         | `Deploy_manual.cfg` (rollback, then time-travel restore)                                                        | `NewCodeHasSchema`                                                                                                                         | VIOLATED, 229 / 105, depth 10 (D3)                            |
|                                                                         | `Deploy_green.cfg` (secrets absent)                                                                             | `GreenImpliesLive`                                                                                                                         | VIOLATED, 15 / 15, depth 5 (D4)                               |
|                                                                         | `Deploy_red.cfg` (smoke test fails)                                                                             | `RedImpliesNotLive`                                                                                                                        | VIOLATED, 183 / 83, depth 9 (D5)                              |
| 2 Release (tag, image, scan, publish, attest, GitHub Release, `latest`) | `Release.tla` / `Release.cfg` (3 versions, v2 pre-release, commit 2 vulnerable)                                 | `OnlyScannedPublished`, `PreNeverLatest`, `ImageImmutable` (no force-moved tag)                                                            | PASS, 50,769 / 12,848, depth 19, 3 s                          |
|                                                                         | `Release_offmain.cfg`                                                                                           | `OnlyMainPublished`                                                                                                                        | VIOLATED, 220 / 112, depth 5 (R1)                             |
|                                                                         | `Release_latest.cfg`                                                                                            | `LatestIsNewestStable`                                                                                                                     | VIOLATED, 908 / 353, depth 9 (R2)                             |
|                                                                         | `Release_partial.cfg`                                                                                           | `PublishedMeansReleased`                                                                                                                   | VIOLATED, 142 / 75, depth 6 (R3)                              |
|                                                                         | `Release_retag.cfg`                                                                                             | `ImageImmutable`                                                                                                                           | VIOLATED, 6,757 / 2,064, depth 10 (R4)                        |
| 3 StackMerge (stacked PRs, merge-async, retarget, rebase)               | `StackMerge.tla` / `StackMerge.cfg` (3 PRs, GitHub enforces required checks and checks `sha` when the job runs) | `MergedChecked`, `MergedReviewed`, `MergedInMain`                                                                                          | PASS, 49,102,925 / 6,690,816, depth 29, 2 min 11 s (1 worker) |
|                                                                         | `StackMerge_noshaexec.cfg` (agent guard is the only check gate; `sha` checked at PUT only)                      | `MergedChecked`                                                                                                                            | VIOLATED, 35,927 / 11,534, depth 8 (S1)                       |
|                                                                         | `StackMerge_noshaexec_server.cfg` (checks enforced by GitHub; `sha` at PUT only)                                | `MergedReviewed`                                                                                                                           | VIOLATED, 137,332 / 39,062, depth 9 (S1)                      |
|                                                                         | `StackMerge_fresh.cfg`                                                                                          | `MergedFresh`                                                                                                                              | VIOLATED, 33,424 / 10,762, depth 8 (S2, documented)           |
| 4 MainCI (is main tested before it is deployed?)                        | `MainCI.tla` / `MainCI.cfg`                                                                                     | `LiveNotRed`                                                                                                                               | VIOLATED, 42 / 27, depth 6 (C1)                               |
|                                                                         | `MainCI_cancelled.cfg`                                                                                          | `LiveNotCancelled`                                                                                                                         | VIOLATED, 12 / 10, depth 5 (C1)                               |
|                                                                         | `MainCI_gate.cfg` (mutant-like repair: deploy waits for green CI)                                               | `LiveNotRed`, `LiveNotCancelled`                                                                                                           | PASS, 44 / 26, depth 9                                        |
| 5 PutPrecondition (a proven decision applied to a stale snapshot)       | `PutPrecondition.tla` / `PutPrecondition.cfg`                                                                   | `OneCreator`                                                                                                                               | VIOLATED, 24 / 18, depth 7 (L1, real bug)                     |
|                                                                         | `PutPrecondition_atomic.cfg` (condition inside the write)                                                       | `OneCreator`                                                                                                                               | PASS, 31 / 21, depth 7                                        |

### Mutation checks (`mutants/`, each removes or weakens one guard of the real design)

| Mutant                         | What it changes (code it mirrors)                                           | Property that must fail                            | TLC                |
| ------------------------------ | --------------------------------------------------------------------------- | -------------------------------------------------- | ------------------ |
| `Deploy_M_swap`                | `wrangler deploy` before `d1 migrations apply` (`deploy.yml:49-66` swapped) | `Compat`                                           | VIOLATED, depth 7  |
| `Deploy_M_continue`            | a failed `d1 migrations apply` does not stop the job                        | `Compat`                                           | VIOLATED, depth 8  |
| `Deploy_M_cancel`              | `cancel-in-progress: true` (`deploy.yml:16` flipped)                        | `NoMidDeployCancel`                                | VIOLATED, depth 7  |
| `Deploy_M_dropnewest`          | pending slot keeps the older run, drops the newest push                     | `DrainedMeansLatest`                               | VIOLATED, depth 19 |
| `Release_M_noscan`             | publish no longer depends on the Trivy scan (`release.yml:141`)             | `OnlyScannedPublished`                             | VIOLATED, depth 5  |
| `Release_M_prelatest`          | `[[ "$VERSION" != *-* ]]` guard removed (`release.yml:176`)                 | `PreNeverLatest`                                   | VIOLATED, depth 5  |
| `StackMerge_M_nobase`          | CLAUDE.md step 1 (base is `main`) removed                                   | `MergedInMain`                                     | VIOLATED, depth 8  |
| `StackMerge_M_nobase_reviewed` | same mutant                                                                 | `MergedReviewed` (a PR below is merged unreviewed) | VIOLATED, depth 7  |
| `StackMerge_M_noreview`        | reviewer guard removed                                                      | `MergedReviewed`                                   | VIOLATED, depth 6  |
| `StackMerge_M_nocheck`         | CLAUDE.md step 2 (checks passed on the head) removed, GitHub not enforcing  | `MergedChecked`                                    | VIOLATED, depth 5  |

Properties checked by an enabled environment feature instead of a copy of the spec: `MonotoneLive`
(`Deploy_rerun`), `OldCodeToleratesSchema` (`Deploy_breaking`), `NewCodeHasSchema` (`Deploy_manual`,
`Deploy_M_swap`), `ImageImmutable` (`Release_retag`), `LatestIsNewestStable` (`Release_latest`).
`TypeOK` is a type check only. `MainCI_gate` and `PutPrecondition_atomic` show the repaired variants pass.

## Findings (every trace was checked against the real files)

Classes: REAL BUG/RISK = a concrete event sequence in the committed workflow or code; DOCUMENTED = the
repository says so; LATENT = true of the design, not triggered by today's content.

**L1. REAL BUG: `PUT` with `If-None-Match: *` (and `If-Match`) is checked on a stale snapshot.**
`packages/webdav/src/handler.ts:514-516` calls `stat(path)` and evaluates the proven
`evaluatePreconditions` on that entry; `:532` then calls `storage.write(path, body, {size, contentType})`
without `ifAbsent`, although `WriteOptions.ifAbsent` ("create only: fail with `exists` when the path holds
anything at commit time", `packages/core/src/storage.ts:94-95`) exists and `durable-object.ts:450` and
`object-store.ts:781` honour it. Only the LOCK path passes it (`handler.ts:870`). There is no
compare-and-set primitive at all for `If-Match: "<etag>"`. Sequence (TLC, 7 steps): client 1 stats `/f` (absent), passes;
client 2 stats `/f` (absent), passes; client 1 writes (201); client 2 writes over it (204, should be 412).
RFC 9110 §13.1 requires the check and the change to be atomic; a lost update is what `If-Match` prevents.
Extra: `apps/api/src/verification.ts:108-130` (`davEffect`) classifies a Dashboard `PUT` with
`If-None-Match: *` as "change" (no step-up), relying on the engine to refuse overwrites; in the race it
does not. Fix: pass `ifAbsent: true` when `If-None-Match: *`; add an `expectedEtag` option for `If-Match`.

**D2. REAL RISK: an older commit can replace a newer deployment.** `deploy.yml` has no step that compares
`GITHUB_SHA` with the tip of `main` (the only guard is the secrets check, `:31-38`), and `workflow_dispatch`
(`:9`, required by `scripts/workflow-secrets.test.ts`) runs from any branch. Sequence (TLC, 14 steps):
commits 1 and 2 are pushed; run 1 fails, run 2 migrates (schema 1) and deploys (live = 2); someone presses
"Re-run all jobs" on run 1 (or dispatches a branch); run 1 builds, applies no migration, deploys commit 1:
production now runs old code on schema 1, and the fix in commit 2 is gone until the next push. With
today's additive migrations the schema is tolerated, so this is a silent regression, not a crash. The
Durable Object state is also not downgrade-safe in general (`durable-object.ts:43-76`: `CREATE TABLE IF NOT
EXISTS` plus a backfill only when `totals` is missing, `:137`; an older Worker does not maintain `totals`).
Fix: first step `git fetch origin main && [ "$(git rev-parse origin/main)" = "$GITHUB_SHA" ] || exit-green`.
Whether the GitHub environment `production` limits branches cannot be seen from the repository (item 3 under "What the models do not prove").

**D1. LATENT: the skew window is only safe because every migration so far is additive.** Nothing enforces
it. Migrations 0000-0008 (`packages/database/drizzle`) contain no `DROP`/`RENAME`; `ALTER TABLE ... ADD` adds
nullable or defaulted columns only (`0005_accounts.sql:31-34`). `tests/integration/compat/upgrade/` upgrades
an OLD database with the NEW code path (rows survive); no test runs the OLD Worker against the NEW schema,
which is exactly the state between `deploy.yml:49-52` and `:58-66` and, indefinitely, after a failed or
cancelled `wrangler deploy` (timeout 20 min, `:21`). A destructive migration breaks the live Worker from the
moment migrations apply. TLC (11 steps): run 1 deploys; run 2 applies the destructive migration; old Worker
live on the new schema. Fix: a CI check that rejects `DROP`, `RENAME` and `NOT NULL` without `DEFAULT` in a
new file under `packages/database/drizzle` (expand/contract), or document the rule in `docs/ci.md`.

**R1. REAL RISK: a release can be built from any commit.** `release.yml:13-14` triggers on any `v*` tag;
no job checks that the tagged commit is on `main` or that `ci.yml` passed on it (`ci.yml:3-8` has no tag
trigger). `docs/deployment/release.md:7-19` states both as prose. TLC (5 steps): tag a commit that is on no
branch of main; image, scan and publish succeed; `latest` moves to it. Fix: `git merge-base --is-ancestor
"$GITHUB_SHA" origin/main` in the first job, and a tag ruleset.

**R2. REAL RISK (latent: no tag exists yet): `latest` is "last publish wins".** `release.yml:176` moves
`latest` for every stable version, not the newest. Two tags pushed together, or a backport tag `v1.0.1`
after `v2.0.0`, put `latest` on whichever publish job finishes last (TLC, 9 steps). Fix: compare versions
before adding `-t latest`.

**R3. LOW RISK: the image and `latest` are public before the attestation exists.** Order in
`release.yml:158-196`: push `<version>-<arch>`, create `<version>` and `latest`, then attest. If an attest
step fails, the `release` job (`needs: publish`) is skipped: a public image without a GitHub Release or
attestation (TLC, 6 steps). Re-running the failed jobs repairs it only while the 7-day artifacts exist
(`retention-days: 7`, `release.yml:80`).

**R4. REAL RISK if no tag ruleset exists on GitHub (none is exported under `.github/rulesets/`; both
export `target: "branch"`): a pushed version can be force-moved.** The second run overwrites the registry
tag `<version>` (`docker push`, `:169`) and then `gh release create` fails because the release exists
(`:241`); the image and the release notes now describe different commits (TLC, 10 steps). Fix: a tag ruleset
(block update and deletion for `v*`) and import it as `.github/rulesets/tags.json`.

**C1. RISK, by design: the Worker is deployed without waiting for CI on main.** `deploy.yml:3-6` and
`ci.yml:3-15` are independent. With `cancel-in-progress: true` and group `CI-refs/heads/main`, the second
of two close pushes cancels the first one's CI, yet commit 1 is deployed (TLC, 5 steps). Because
`strict_required_status_checks_policy` is false (`main.json:35`, `docs/ci.md:103`), two PRs that are each
green can make a red main; it deploys (TLC, 6 steps) and the red CI arrives after. Matches the owner's
"ship fast" rule but is nowhere stated in `deploy.yml`.

**D3, D4, D5. DOCUMENTED.** D3: `release.md` orders rollback before time-travel restore; the reverse order
leaves new code on an old schema. D4: `deploy.yml:30,37` "the workflow succeeds without deploying"; adding
the secrets later does not trigger a deploy until the next push. D5: the smoke test runs after the new
version is live (`:67-70`), so a red run can mean "live"; there is no automatic rollback.

**S1, S2. StackMerge.** With the procedure as written and GitHub behaving as `CLAUDE.md` states, every
merged PR had its checks passed and its diff reviewed, and none landed outside `main` (49 million states).
It depends on two behaviours the repository cannot show: (S1) GitHub verifies `sha` when the asynchronous
job RUNS, or at least enforces the required checks then (the main ruleset has no bypass actor, so the
checks are GitHub-enforced). If `sha` is checked only when the PUT arrives, a push between PUT and job
(including GitHub's own rebase push, or a fix by another session) merges an unreviewed head (the review
guard is agent discipline only; GitHub does not enforce it). (S2, documented in `docs/ci.md:103`) a head
tested against an older `main` may merge.

## Laws (`packages/laws`)

76 laws in `LAWS.bend`; `PROOF.bend` holds `def L.<law>` for all 76 (checked by script), contains no
`assume`, `axiom` or placeholder, and equals the output of `scripts/laws-proofs.ts` (regenerated in a scratch
copy and diffed). The constructor lists in `scripts/laws-proofs.ts` (`FINITE`) match all 47 `type`
declarations of the modules exactly (compared by script), so the exhaustive-case proofs miss no
constructor. Laws over `Nat` and lists have hand proofs in `packages/laws/proofs/`.

Judgement of the laws themselves: none is vacuous (each antecedent is satisfiable on its finite domain). Weak
or redundant: `write_into_folder`, `write_replaces_existing`, `mkcol_creates_new`, `remove_keeps_root`,
`copy_writes_safely`, `copy_skips_what_is_there`, `import_refuses_ownerless`, `name_rejects_separators`,
`name_bounded`, `path_bounded`, `scope_*`, `step_up_needs_fresh`, `only_step_up_refused`, `fresh_permits`,
`end_self_confirms` are one-way corollaries of an exact law (`*_decides_in_order`, `copy_action_exact`,
`name_accepted`, `authorize_matches_spec`, `step_up_exactly_sensitive`). The `*_exact` laws compare a module
with a second table written in `LAWS.bend`, so they catch accidental edits, not a shared misreading.
`range_inside` assumes a valid range; `parseRange` enforces it (`headers.ts:39`) and `resolveRange` throws
otherwise (`ranges.ts:31-32`).

| Law group (module)                     | Laws                                                                                  | Wired to production at                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| namespace (`transfer`)                 | write/mkcol/remove/copy/move decisions, `limit_exact`, `resume_*`                     | `storage/src/durable-object.ts:373,496,521,563,571`; `storage/src/object-store.ts:510,622,632,776,824,843`                     |
| key permissions, scope (`policy`)      | `authorize_matches_spec`, `read_only_never_writes`, `denied_outside_scope`, `scope_*` | `webdav/src/tables/world.ts:159`, `apps/api/src/app.ts:480-490` through the optional `authorize` callback (see the list below) |
| conditional requests (`preconditions`) | `preconditions_in_rfc_order`                                                          | `webdav/src/handler.ts:288`, on a stat snapshot (finding L1)                                                                   |
| ranges                                 | `range_inside`, `range_unsatisfiable_exactly`, `range_exact`                          | `webdav/src/handler.ts:490`                                                                                                    |
| names, paths                           | `name_*`, `path_bounded`                                                              | `storage/src/object-store.ts:201,233,287`, `webdav/src/paths.ts:19`, `core/src/scope.ts`                                       |
| imports                                | `import_*`                                                                            | `core/src/archive.ts:335,342`                                                                                                  |
| migration copy (`copying`)             | `copy_*`                                                                              | `migrate/src/migrate.ts:292`                                                                                                   |
| locks, If header                       | `lock_*`, `if_*`, `unlock_exact`                                                      | `webdav/src/locks.ts:60,63,67`; `handler.ts:424-440,899`                                                                       |
| failure statuses                       | `failure_*`                                                                           | `handler.ts:329-331` (three exceptions below)                                                                                  |
| PROPFIND                               | `propfind_*`, `property_source_exact`                                                 | `handler.ts:657,721`                                                                                                           |
| object-store errors                    | `object_*`, `refused_*`, `copy_refused_exact`                                         | `storage/src/s3.ts:120`; `object-store.ts:476,492,651,711`                                                                     |
| Mount namespace                        | `mount_*`                                                                             | `core/src/mounts.ts:70,99`                                                                                                     |
| HTTP framing                           | `measured_length_exact`, `fixed_length_exact`, `url_*`, `root_*`                      | `apps/api/src/node-server.bun.ts:55,186`, `fixed-length.workers.ts:23`, `app.ts:559`                                           |
| step-up verification                   | `step_up_*`, `reads_ask_nothing`, ...                                                 | `core/src/instance.ts:399`, `app.ts:513` (the route-to-effect tables are not a law)                                            |
| client address                         | `forwarding_*`                                                                        | `apps/api/src/client-address.bun.ts:69` (Bun only; Workers trust `cf-connecting-ip`, `instance.workers.ts:177`)                |

Every exported function of `packages/laws/src/index.ts` has a production caller (searched); no law is
unwired. Decisions that production makes WITHOUT a law:

- `webdav/src/handler.ts:618-619`: COPY/MOVE answer `exists` with 412 and `root`/`into-itself` with 403 by hand;
  `failure_status_exact` pins `exists` to 405 (the MKCOL answer), so the same failure name has two statuses
  and only one is proven.
- `handler.ts:476-484` (If-Range), `:587-590` and `:841-843` (Overwrite and Depth validity per method),
  `:511,531` (the 413 size limit): header logic with tests only.
- Lock lifetime: `webdav/src/locks.ts` (`expires > now`), the timeout clamp `handler.ts:807`, refresh `:822`.
- Sign-in and step-up lockout arithmetic: `packages/auth/src/attempts.ts` (5 attempts, 15 minutes, one SQL
  statement) is a pure decision written in TypeScript/SQL, contrary to the Bend rule in `CLAUDE.md`.
- Route-to-effect classification: `apps/api/src/verification.ts` (`API_ACTIONS` :17, `AUTH_ACTIONS` :59,
  `davEffect` :108). The law proves effect -> level only; a wrong label (for example `POST /api/mounts` as
  "change") is outside every law. `app.test.ts` checks only that each route has an entry.
- The single owner: SQL trigger `0005_accounts.sql:38-41`; `import_needs_one_owner` covers the export only.
- `authorize` is optional in `WebDavOptions` (`handler.ts:75`) and each use is `!options.authorize || ...`
  (`:362,366,593,924`): omitting it allows everything. Production passes it at `app.ts:480` and
  `world.ts:154`; the type does not force it.
- Check-then-act: laws decide on facts read earlier (`decideWrite` at `object-store.ts:776` on S3 is a
  read followed by a write over HTTP), so atomicity is outside every law (finding L1 is one case).
- `PROOF.bend` currency is not checked: `laws-build.ts --check` runs `bend PROOF.bend` on the committed file;
  if a law is added to `LAWS.bend` and `bun run laws:proofs` is forgotten, nothing compares the two.
  Whether Bend itself rejects a law that has no `def L.<law>` could not be tested here (Bend is not installed).

## What the models do not prove

1. The models are bounded (3-4 commits, 2-3 versions, 3 PRs, at most 3 head versions) and abstract: they
   check orderings, not the content of commands. A pass covers that bound, not the whole system.
2. GitHub behaviour is assumed from documentation and `CLAUDE.md`: pending-slot replacement in concurrency
   groups, re-runs using the old SHA, merge-async semantics, rebase-after-retarget order, `sha` validated
   at PUT time. Open question: whether `sha` is validated again when the async job runs.
3. Repository settings that are not in the repository: the `production` environment (branch rules, required
   reviewers), tag rulesets, artifact retention, the Cloudflare token's scope. Item 3.
4. `wrangler d1 migrations apply` is assumed to apply each file atomically and record it in the same
   transaction; a multi-file apply may stop between files (modelled), but a half-applied file is not.
5. Durable Object table schemas (`durable-object.ts:43-76`) have no version, only `IF NOT EXISTS`; their
   skew against code is not modelled (the Worker rollback hazard is described under D2).
6. `Deploy` ignores in-flight requests on the old version, the Dashboard JavaScript cached in a browser tab
   (old UI against the new API), and Worker secrets (`DAVLOOM_SECRET` absent makes the Worker answer errors,
   a fail-closed state not modelled here).
7. The laws were judged by reading and by script (constructor lists, proof presence and currency); the
   Bend toolchain was not run, so the proofs themselves were not re-checked.
8. The PutPrecondition model is a two-client abstraction of one call path; the interleaving is real in the
   handler, but the model does not show how S3 and the Durable Object differ.
