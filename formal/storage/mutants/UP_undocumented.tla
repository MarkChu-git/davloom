\* MUTANT UP_undocumented: a D1 restore with the new Worker still deployed
\* base: ../UpgradePipeline.tla; expected: TLC reports ServingCompatible violated
---- MODULE UP_undocumented ---------------------------
(***************************************************************************)
(* The upgrade of a Cloudflare deployment: D1 migrations first, then the   *)
(* Worker; and the two rollbacks that docs/deployment/release.md gives.    *)
(* The question: can a Worker ever serve requests on a database whose      *)
(* schema it cannot work with?                                             *)
(*                                                                         *)
(* Code and documents modelled                                             *)
(*   .github/workflows/deploy.yml l. 12-14 (one run at a time), l. 49-52   *)
(*       `wrangler d1 migrations apply`, l. 58-66 `wrangler deploy`,       *)
(*       a failed step stops the job                                       *)
(*   packages/database/drizzle/0000..0008 + meta/_journal.json: every      *)
(*       migration so far only adds (CREATE TABLE, CREATE INDEX, ADD       *)
(*       COLUMN, one trigger): read, not parsed                            *)
(*   docs/deployment/release.md "Cloudflare Workers": `wrangler rollback` *)
(*       changes only the Worker; D1 Time Travel restore is run AFTER the  *)
(*       Worker rollback, only when the version being left migrated D1    *)
(*   Bun/Docker (instance.bun.ts l. 89, drizzle's migrator): the process   *)
(*       migrates at start, in one transaction, before it serves          *)
(*                                                                         *)
(* Abstracted away: what a migration changes (a migration is "breaking"   *)
(* for the previous Worker or not), data written between steps, the       *)
(* d1_migrations table (it lives in D1, so a restore forgets the same     *)
(* migrations as the schema), Durable Object migrations (tag v1 only).   *)
(*                                                                         *)
(* Constants:                                                              *)
(*   Breaking          the migration numbers that the previous Worker      *)
(*                     cannot work with (the repository has none)          *)
(*   AtomicMigration   a migration file applies all or nothing (D1 batch;  *)
(*                     assumption, see README)                             *)
(*   Documented        a D1 restore is only run after the Worker rolled   *)
(*                     back (release.md order)                             *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS N, Breaking, AtomicMigration, Documented, MaxRuns

VARIABLES s, partial, c, pc, runs

vars == <<s, partial, c, pc, runs>>

Init == s = 0 /\ partial = FALSE /\ c = "old" /\ pc = "idle" /\ runs = 0

\* A push to main starts a run (runs are serial: concurrency group `deploy`).
Run == /\ pc = "idle" /\ runs < MaxRuns /\ pc' = "migrating" /\ runs' = runs + 1
       /\ UNCHANGED <<s, partial, c>>

MigrateOk == /\ pc = "migrating" /\ ~partial /\ s < N
             /\ s' = s + 1 /\ UNCHANGED <<partial, c, pc, runs>>

\* A migration fails (a statement errors, the connection drops).  All-or-nothing, or half done.
MigrateFail == /\ pc = "migrating" /\ (partial \/ s < N)
               /\ pc' = "idle"
               /\ partial' = IF AtomicMigration \/ partial THEN partial ELSE TRUE
               /\ UNCHANGED <<s, c, runs>>

MigrateDone == /\ pc = "migrating" /\ ~partial /\ s = N
               /\ pc' = "migrated" /\ UNCHANGED <<s, partial, c, runs>>

Deploy == /\ pc = "migrated" /\ c' = "new" /\ pc' = "idle" /\ UNCHANGED <<s, partial, runs>>
DeployFail == /\ pc = "migrated" /\ pc' = "idle" /\ UNCHANGED <<s, partial, c, runs>>

\* wrangler rollback: the Worker only.
RollbackWorker == /\ c = "new" /\ pc = "idle" /\ c' = "old" /\ UNCHANGED <<s, partial, pc, runs>>

\* D1 Time Travel: the schema (and the migrations table) go back to an earlier point.
TimeTravel == /\ pc = "idle" /\ s > 0 /\ (Documented => c = "old")
              /\ \E k \in 0..(s - 1) : s' = k
              /\ partial' = FALSE /\ UNCHANGED <<c, pc, runs>>

Next == Run \/ MigrateOk \/ MigrateFail \/ MigrateDone \/ Deploy \/ DeployFail \/ RollbackWorker \/ TimeTravel

Spec == Init /\ [][Next]_vars

\* The previous Worker works on a schema with any migration that is not breaking for it, and on
\* the schema it was written for; the new Worker needs all N migrations.
OldWorks == \A k \in 1..s : k \notin Breaking
Compatible == IF c = "old" THEN OldWorks ELSE s = N

\* Whichever Worker serves, the schema it finds is one it works with.
ServingCompatible == Compatible

\* A failed run never leaves a migration half applied (a half applied one fails again on every
\* later run: CREATE TABLE of a table that exists).
NoHalfMigration == ~partial
=============================================================================
