---------------------------- MODULE MainCI ----------------------------
(***************************************************************************)
(* Machine 4: is a commit tested on main before it is deployed?            *)
(*                                                                         *)
(* Models                                                                  *)
(*  .github/workflows/ci.yml:3-15 `on: push: branches: [main]` and          *)
(*    `concurrency: group CI-<ref>, cancel-in-progress: true`: for a push  *)
(*    to main the group is `CI-refs/heads/main`, so a second push cancels   *)
(*    the CI run of the first.                                              *)
(*  .github/workflows/deploy.yml:3-6 `on: push: branches: [main]`: an      *)
(*    independent workflow; no `needs`, no `workflow_run`, no step that    *)
(*    reads the CI result of github.sha.                                    *)
(*  .github/rulesets/main.json:35 `strict_required_status_checks_policy:   *)
(*    false` (docs/ci.md:103 "A branch does not have to be up to date with *)
(*    main to merge"): two PRs that are green alone can make a red main.   *)
(*                                                                         *)
(* Abstraction: Broken = commits whose CI fails although the PR checks of  *)
(* every PR in them passed (a semantic merge conflict). Deploy runs are    *)
(* instantaneous here: this machine only asks what is live vs. CI results. *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS N, Broken, GateOnCI

VARIABLES pushed, ci, live
\* ci[c] in {"none","running","pass","fail","cancelled"}
vars == <<pushed, ci, live>>
Commits == 1..N

Init == pushed = 0 /\ ci = [c \in Commits |-> "none"] /\ live = 0

(* A push starts the CI of the new commit and, cancel-in-progress, cancels the running one. *)
Push ==
  /\ pushed < N
  /\ pushed' = pushed + 1
  /\ ci' = [c \in Commits |->
             IF c = pushed + 1 THEN "running"
             ELSE IF ci[c] = "running" THEN "cancelled" ELSE ci[c]]
  /\ UNCHANGED live

Finish(c) ==
  /\ ci[c] = "running"
  /\ ci' = [ci EXCEPT ![c] = IF c \in Broken THEN "fail" ELSE "pass"]
  /\ UNCHANGED <<pushed, live>>

(* deploy.yml: the Worker of github.sha goes live, whatever CI says (GateOnCI = mutant). *)
Deploy(c) ==
  /\ c <= pushed /\ c > live
  /\ (GateOnCI => ci[c] = "pass")
  /\ live' = c
  /\ UNCHANGED <<pushed, ci>>

Quiescent == pushed = N /\ \A c \in Commits: ci[c] # "running" /\ UNCHANGED vars

Next == Quiescent \/ Push \/ \E c \in Commits: Finish(c) \/ Deploy(c)
Spec == Init /\ [][Next]_vars

(* M1: the live commit's CI on main did not fail.     *)
LiveNotRed == live # 0 => ci[live] # "fail"
(* M2: the live commit's CI on main was not cancelled by a newer push. *)
LiveNotCancelled == live # 0 => ci[live] # "cancelled"
(* (A commit that is live while its CI still runs is by design: both start at the push.) *)
=============================================================================
