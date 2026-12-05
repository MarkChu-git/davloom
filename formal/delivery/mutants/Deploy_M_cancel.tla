---------------------------- MODULE Deploy_M_cancel ----------------------------
(***************************************************************************)
(* Machine 1: the life of a production deploy and the skew window between   *)
(* the D1 schema and the Worker code.                                       *)
(*                                                                         *)
(* Models                                                                  *)
(*  .github/workflows/deploy.yml                                           *)
(*    :3-6   on push to main, workflow_dispatch                            *)
(*    :14-16 concurrency group `deploy`, cancel-in-progress: false         *)
(*    :21    timeout-minutes: 20 (abort at any step)                       *)
(*    :31-38 "Check for the Cloudflare secrets" (absent => green, no deploy)*)
(*    :46-48 Build the Dashboard                                           *)
(*    :49-52 `wrangler d1 migrations apply davloom --remote`  (MIGRATE)    *)
(*    :58-66 `wrangler deploy` (code + static assets as one version)       *)
(*    :67-70 smoke test (optional, after the deploy is live)               *)
(*  apps/api/wrangler.jsonc:44-45 (`migrations`) (`migrations` tag v1, Durable Objects)   *)
(*  packages/database/drizzle/0000..0008 (all additive: no DROP/RENAME,    *)
(*    no NOT NULL column without default; checked with grep).              *)
(*  docs/deployment/release.md "Cloudflare Workers" (wrangler rollback,    *)
(*    D1 time-travel restore).                                             *)
(*                                                                         *)
(* GitHub concurrency semantics assumed (docs): per group at most one      *)
(* running and one pending run; a newer pending run REPLACES the older     *)
(* pending one; cancel-in-progress false never cancels the running run.    *)
(*                                                                         *)
(* Abstractions: commit k is the k-th push to main. Commit k ships         *)
(* migrations up to level Need(k)=k-1 (so commit 1 needs the base schema,  *)
(* commit 2 adds migration 1, ...). Code k needs schema >= Need(k) and     *)
(* tolerates any newer schema made only of non-Breaking migrations.        *)
(* Breaking = set of migration levels that would break the previous code   *)
(* (a DROP/RENAME/NOT NULL column). In the real repo Breaking = {}.        *)
(* A D1 migration file is atomic and recorded atomically (wrangler); a     *)
(* multi-file apply can stop between files (modelled as partial prefix).   *)
(* Not modelled: Durable Object class migrations (only tag v1 exists),     *)
(* assets upload vs. version activation (one atomic version), secrets      *)
(* set on the Worker, GitHub environment approvals, in-flight requests.    *)
(***************************************************************************)
(* MUTANT: concurrency `cancel-in-progress: true` (deploy.yml:16 flipped): a push cancels the running deploy. *)
EXTENDS Naturals, FiniteSets

CONSTANTS N,             \* number of pushes to main
          Breaking,      \* migration levels that break the previous Worker
          AllowRerun,    \* UI "Re-run jobs" of an older run is possible
          AllowRollback, \* manual `wrangler rollback`
          AllowRestore,  \* manual D1 time-travel restore (schema goes back)
          SecretsChoices \* {TRUE} secrets always set; {TRUE,FALSE} may be absent

VARIABLES pushed,   \* commits pushed to main so far
          run,      \* the running workflow run: [c, ph]
          pending,  \* the pending run (a commit) or 0
          live,     \* commit whose Worker code serves traffic (0 = none)
          schema,   \* highest D1 migration level applied
          tainted,  \* some run ended other than "success", or a manual action ran
          lastRes,  \* [c, res] of the last finished run
          midCancel,\* a run was auto-cancelled after migrating and before deploying
          hist      \* commits that were live before (for rollback)

vars == <<pushed, run, pending, live, schema, tainted, lastRes, midCancel, hist>>

Need(c) == c - 1
Max(a, b) == IF a > b THEN a ELSE b
IdleRun == [c |-> 0, ph |-> "idle"]

TypeOK ==
  /\ pushed \in 0..N
  /\ run.ph \in {"idle", "queued", "secrets", "built", "migrated", "deployed"}
  /\ pending \in 0..N
  /\ live \in 0..N
  /\ schema \in 0..N
  /\ tainted \in BOOLEAN
  /\ midCancel \in BOOLEAN

Init ==
  /\ pushed = 0 /\ run = IdleRun /\ pending = 0 /\ live = 0 /\ schema = 0
  /\ tainted = FALSE /\ lastRes = [c |-> 0, res |-> "none"]
  /\ midCancel = FALSE /\ hist = {}

(* A run for commit c enters the group `deploy` (a push to main, or a re-run). *)
(* deploy.yml:14-16: cancel-in-progress false => the running run is kept and  *)
(* the new run waits in the single pending slot, replacing an older pending.  *)
Enqueue(c) ==
  /\ IF run.ph = "idle"
       THEN (run' = [c |-> c, ph |-> "queued"] /\ pending' = 0)
       ELSE (pending' = 0 /\ run' = [c |-> c, ph |-> "queued"])
  /\ midCancel' = (midCancel \/ run.ph \in {"migrated"})

Push ==
  /\ pushed < N
  /\ pushed' = pushed + 1
  /\ Enqueue(pushed + 1)
  /\ UNCHANGED <<live, schema, tainted, lastRes, hist>>

(* The run ends; the pending run, if any, starts. *)
Finish(res, bad) ==
  /\ lastRes' = [c |-> run.c, res |-> res]
  /\ IF pending # 0
       THEN (run' = [c |-> pending, ph |-> "queued"] /\ pending' = 0)
       ELSE (run' = IdleRun /\ pending' = pending)
  /\ tainted' = (tainted \/ bad)
  /\ UNCHANGED <<pushed, midCancel>>

(* deploy.yml:36-43 *)
CheckSecrets ==
  /\ run.ph = "queued"
  /\ \E s \in SecretsChoices:
       IF s THEN (/\ run' = [run EXCEPT !.ph = "secrets"]
                  /\ UNCHANGED <<pushed, pending, lastRes, tainted, midCancel>>)
            ELSE Finish("success", TRUE)   \* deploy.yml:37 notice, job stays green
  /\ UNCHANGED <<live, schema, hist>>

(* deploy.yml:49 *)
Build ==
  /\ run.ph = "secrets"
  /\ run' = [run EXCEPT !.ph = "built"]
  /\ UNCHANGED <<pushed, pending, live, schema, tainted, lastRes, midCancel, hist>>

(* deploy.yml:50-53: applies every missing migration file in order. *)
Migrate ==
  /\ run.ph = "built"
  /\ \/ /\ schema' = Max(schema, Need(run.c))
        /\ run' = [run EXCEPT !.ph = "migrated"]
        /\ UNCHANGED <<pushed, pending, live, tainted, lastRes, midCancel, hist>>
     \/ /\ Need(run.c) > schema                     \* a file fails part-way
        /\ \E k \in schema..(Need(run.c) - 1): schema' = k
        /\ Finish("failure", TRUE)
        /\ UNCHANGED <<live, hist>>

(* deploy.yml:60-66: the new version becomes live in one step. *)
DeployWorker ==
  /\ run.ph = "migrated"
  /\ live' = run.c
  /\ hist' = IF live = 0 THEN hist ELSE hist \cup {live}
  /\ run' = [run EXCEPT !.ph = "deployed"]
  /\ UNCHANGED <<pushed, pending, schema, tainted, lastRes, midCancel>>

(* deploy.yml:68-70: the deployment is already live when the smoke test runs. *)
Smoke ==
  /\ run.ph = "deployed"
  /\ \E r \in {"success", "failure"}: Finish(r, r = "failure")
  /\ UNCHANGED <<live, schema, hist>>

(* Timeout (:20), runner loss, a person pressing Cancel: at any step. *)
Abort ==
  /\ run.ph # "idle"
  /\ \E r \in {"failure", "cancelled"}: Finish(r, TRUE)
  /\ UNCHANGED <<live, schema, hist>>

(* "Re-run all jobs" of an older run: GitHub re-runs with the OLD github.sha. *)
(* deploy.yml has no step that compares github.sha with the tip of main.     *)
Rerun ==
  /\ AllowRerun
  /\ \E c \in 1..pushed:
       /\ c < pushed
       /\ Enqueue(c)
  /\ UNCHANGED <<pushed, live, schema, tainted, lastRes, hist>>

(* docs/deployment/release.md: `wrangler rollback <version>`, outside the group *)
Rollback ==
  /\ AllowRollback
  /\ \E h \in hist: live' = h
  /\ tainted' = TRUE
  /\ UNCHANGED <<pushed, run, pending, schema, lastRes, midCancel, hist>>

(* docs/deployment/release.md: `wrangler d1 time-travel restore`. *)
Restore ==
  /\ AllowRestore
  /\ schema > 0
  /\ \E k \in 0..(schema - 1): schema' = k
  /\ tainted' = TRUE
  /\ UNCHANGED <<pushed, run, pending, live, lastRes, midCancel, hist>>

(* Terminal stuttering, so that a quiescent state is not reported as a deadlock. *)
Quiescent == pushed = N /\ run.ph = "idle" /\ UNCHANGED vars

Next == Quiescent \/ Push \/ CheckSecrets \/ Build \/ Migrate \/ DeployWorker \/ Smoke \/ Abort
        \/ Rerun \/ Rollback \/ Restore

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
(* PROPERTIES *)

(* P1a: the live code always finds the tables and columns it needs. *)
NewCodeHasSchema == live # 0 => schema >= Need(live)

(* P1b: the live code tolerates every migration applied after its own. *)
OldCodeToleratesSchema ==
  live # 0 => \A m \in (Need(live) + 1)..schema : m \notin Breaking

(* P1: the skew window never hurts: P1a /\ P1b. *)
Compat == NewCodeHasSchema /\ OldCodeToleratesSchema

(* P2: a deploy never moves production back to an older commit. *)
MonotoneLive == [][live' >= live]_vars

(* P3: when the queue has drained and nothing went wrong, production runs  *)
(* the last commit pushed (the pending slot replaces, never drops, newest). *)
DrainedMeansLatest ==
  (run.ph = "idle" /\ pending = 0 /\ ~tainted) => live = pushed

(* P4: a push never cancels a run between its migration and its deploy.    *)
NoMidDeployCancel == ~midCancel

(* P5 (documented exception, deploy.yml:8-9 and :37-42): green = deployed.  *)
GreenImpliesLive ==
  (run.ph = "idle" /\ lastRes.res = "success") => live >= lastRes.c

(* P6 (design observation): a red run means its commit is not live.        *)
RedImpliesNotLive ==
  (run.ph = "idle" /\ lastRes.res \in {"failure", "cancelled"}) => live < lastRes.c

=============================================================================
