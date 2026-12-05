------------------------- MODULE StackMerge_M_nobase_reviewed -------------------------
(***************************************************************************)
(* Machine 3: the life of a stack of pull requests merged with GitHub's    *)
(* asynchronous merge API, as CLAUDE.md "Pull requests" prescribes.         *)
(*                                                                         *)
(* Models                                                                  *)
(*  CLAUDE.md "Pull requests", steps 1-5 (the agent) and the GitHub        *)
(*    behaviours it states: merge-async of a stacked PR also merges every   *)
(*    open PR below it; a PR outside GitHub's stack is merged into its     *)
(*    base branch, not into main; after the PR below merges GitHub first   *)
(*    retargets the next PR to main and THEN pushes a rebased head.        *)
(*  .github/rulesets/main.json:4 `bypass_actors: []` and :41-50 the        *)
(*    required status checks (strict_required_status_checks_policy:false,  *)
(*    :40) => GitHub itself refuses to merge a head without its required   *)
(*    checks (ServerChecks) but does not require the PR to be up to date   *)
(*    with main. .github/rulesets/main-reviews.json: two approvals, which  *)
(*    `bypass_rules=true` bypasses (admin, pull_request mode).             *)
(*  .github/workflows/ci.yml:3-14 checks run per head SHA; cancelled by a  *)
(*    newer push to the same PR.                                           *)
(*                                                                         *)
(* Abstractions: N stacked PRs, PR 1 at the bottom. Heads and diffs are    *)
(* version numbers. A rebase changes the head but not the diff; an agent   *)
(* "Fix" changes both. Reviews bind to a diff version, checks to a head.   *)
(* `checks passed` means every required check succeeded on that head. Merge *)
(* method `merge`. The reviewer subagent is modelled as `Review`. One      *)
(* agent, one merge job at a time. ShaAtExec = does GitHub verify `sha`    *)
(* when the async job RUNS (not documented; both values are checked).      *)
(* Not modelled: conflicts during rebase (GitHub stops), PRs from others,   *)
(* Renovate, merge queues, closing a PR.                                    *)
(***************************************************************************)
(* MUTANT: CLAUDE.md step 1 dropped: the agent merges a PR without checking that its base is main. *)
EXTENDS Naturals

CONSTANTS N, MaxHead, MaxTip, ServerChecks, ShaAtExec

VARIABLES st,       \* "open" | "merged"
          base,     \* "main" | "prev" (branch of the PR below) | "stale" (a merged branch)
          inStack,  \* still part of GitHub's stack
          head, diff, checked, reviewed, tested,
          needRe, needRb,   \* GitHub's pending retarget and rebase of the PR
          mainHas,  \* PRs whose commits reached main
          info,     \* facts about each PR at the moment it merged
          agPR, agHead,     \* the agent's read of a PR and its head
          job,      \* the merge-async job: [pr, sha], pr = 0 when none
          mainTip

vars == <<st, base, inStack, head, diff, checked, reviewed, tested, needRe, needRb,
          mainHas, info, agPR, agHead, job, mainTip>>

PRs == 1..N
NoJob == [pr |-> 0, sha |-> 0]
Min(a, b) == IF a < b THEN a ELSE b

Init ==
  /\ st = [i \in PRs |-> "open"]
  /\ base = [i \in PRs |-> IF i = 1 THEN "main" ELSE "prev"]
  /\ inStack = [i \in PRs |-> TRUE]
  /\ head = [i \in PRs |-> 1] /\ diff = [i \in PRs |-> 1]
  /\ checked = [i \in PRs |-> 0] /\ reviewed = [i \in PRs |-> 0] /\ tested = [i \in PRs |-> 0]
  /\ needRe = [i \in PRs |-> FALSE] /\ needRb = [i \in PRs |-> FALSE]
  /\ mainHas = {}
  /\ info = [i \in PRs |-> [chk |-> TRUE, rev |-> TRUE, fresh |-> TRUE]]
  /\ agPR = 0 /\ agHead = 0 /\ job = NoJob /\ mainTip = 0

-----------------------------------------------------------------------------
(* Environment: CI, the reviewer, the author, other pushes, GitHub's stack *)

(* ci.yml: the required checks pass on the current head (a failing run is *)
(* simply no step).                                                        *)
CI(i) ==
  /\ st[i] = "open" /\ checked[i] # head[i]
  /\ checked' = [checked EXCEPT ![i] = head[i]]
  /\ tested' = [tested EXCEPT ![i] = mainTip]
  /\ UNCHANGED <<st, base, inStack, head, diff, reviewed, needRe, needRb, mainHas, info,
                 agPR, agHead, job, mainTip>>

(* CLAUDE.md: a subagent that did not write the change reviews the diff. *)
Review(i) ==
  /\ st[i] = "open"
  /\ reviewed' = [reviewed EXCEPT ![i] = diff[i]]
  /\ UNCHANGED <<st, base, inStack, head, diff, checked, tested, needRe, needRb, mainHas, info,
                 agPR, agHead, job, mainTip>>

(* The author pushes a fix: new head, new diff. *)
Fix(i) ==
  /\ st[i] = "open" /\ head[i] < MaxHead
  /\ head' = [head EXCEPT ![i] = head[i] + 1]
  /\ diff' = [diff EXCEPT ![i] = diff[i] + 1]
  /\ UNCHANGED <<st, base, inStack, checked, reviewed, tested, needRe, needRb, mainHas, info,
                 agPR, agHead, job, mainTip>>

(* Another change reaches main (a different PR, Renovate): main moves. *)
OtherPush ==
  /\ mainTip < MaxTip
  /\ mainTip' = mainTip + 1
  /\ UNCHANGED <<st, base, inStack, head, diff, checked, reviewed, tested, needRe, needRb,
                 mainHas, info, agPR, agHead, job>>

(* The PR leaves GitHub's stack (CLAUDE.md step 1: `.stack` prints null). *)
LeaveStack(j) ==
  /\ st[j] = "open" /\ inStack[j] /\ j > 1
  /\ inStack' = [inStack EXCEPT ![j] = FALSE]
  /\ needRe' = [needRe EXCEPT ![j] = FALSE]
  /\ needRb' = [needRb EXCEPT ![j] = FALSE]
  /\ base' = [base EXCEPT ![j] = IF base[j] = "prev" /\ st[j - 1] = "merged" THEN "stale" ELSE base[j]]
  /\ UNCHANGED <<st, head, diff, checked, reviewed, tested, mainHas, info, agPR, agHead, job,
                 mainTip>>

(* GitHub, after the PR below merged: first retarget to main ... *)
GHRetarget(j) ==
  /\ needRe[j] /\ st[j] = "open"
  /\ base' = [base EXCEPT ![j] = "main"]
  /\ needRe' = [needRe EXCEPT ![j] = FALSE]
  /\ UNCHANGED <<st, inStack, head, diff, checked, reviewed, tested, needRb, mainHas, info,
                 agPR, agHead, job, mainTip>>

(* ... and only then push a rebased head: new sha, same diff, no checks yet. *)
GHRebase(j) ==
  /\ needRb[j] /\ ~needRe[j] /\ st[j] = "open" /\ head[j] < MaxHead
  /\ head' = [head EXCEPT ![j] = head[j] + 1]
  /\ needRb' = [needRb EXCEPT ![j] = FALSE]
  /\ UNCHANGED <<st, base, inStack, diff, checked, reviewed, tested, needRe, mainHas, info,
                 agPR, agHead, job, mainTip>>

-----------------------------------------------------------------------------
(* The agent, CLAUDE.md steps 1-5 *)

(* Step 1 for a PR that left the stack: `but pull`, push, `gh pr edit --base main`. *)
AgManualRetarget(j) ==
  /\ st[j] = "open" /\ ~inStack[j] /\ base[j] = "stale" /\ head[j] < MaxHead
  /\ base' = [base EXCEPT ![j] = "main"]
  /\ head' = [head EXCEPT ![j] = head[j] + 1]
  /\ UNCHANGED <<st, inStack, diff, checked, reviewed, tested, needRe, needRb, mainHas, info,
                 agPR, agHead, job, mainTip>>

(* Steps 1-2: the base is main, the head is the commit whose checks passed, *)
(* and (product code) a reviewer saw this diff.                              *)
AgRead(n) ==
  /\ agPR = 0 /\ job.pr = 0 /\ st[n] = "open"
  /\ checked[n] = head[n]                   \* GUARD G2: step 2
  /\ reviewed[n] = diff[n]                  \* GUARD G3: reviewer found no defect
  /\ agPR' = n /\ agHead' = head[n]
  /\ UNCHANGED <<st, base, inStack, head, diff, checked, reviewed, tested, needRe, needRb,
                 mainHas, info, job, mainTip>>

(* Step 3: PUT .../merge-async -f sha=<head>. GitHub answers at once and   *)
(* refuses a sha that is not the head now.                                  *)
AgPut ==
  /\ agPR # 0
  /\ job' = IF head[agPR] = agHead THEN [pr |-> agPR, sha |-> agHead] ELSE NoJob
  /\ agPR' = 0 /\ agHead' = 0
  /\ UNCHANGED <<st, base, inStack, head, diff, checked, reviewed, tested, needRe, needRb,
                 mainHas, info, mainTip>>

(* Step 4: GitHub runs the job later. *)
Merged(S, where) ==
  /\ st' = [i \in PRs |-> IF i \in S THEN "merged" ELSE st[i]]
  /\ mainHas' = IF where = "main" THEN mainHas \cup S ELSE mainHas
  /\ info' = [i \in PRs |-> IF i \in S
                 THEN [chk |-> checked[i] = head[i], rev |-> reviewed[i] = diff[i],
                       fresh |-> tested[i] = mainTip]
                 ELSE info[i]]
  /\ mainTip' = IF where = "main" THEN Min(mainTip + 1, MaxTip) ELSE mainTip
  \* GitHub retargets and rebases the next PR of the stack, when it is still in it.
  /\ needRe' = [j \in PRs |-> IF j - 1 \in S /\ j \notin S /\ st[j] = "open" /\ inStack[j]
                                THEN TRUE ELSE needRe[j]]
  /\ needRb' = [j \in PRs |-> IF j - 1 \in S /\ j \notin S /\ st[j] = "open" /\ inStack[j]
                                THEN TRUE ELSE needRb[j]]
  /\ base' = [j \in PRs |-> IF j - 1 \in S /\ j \notin S /\ st[j] = "open" /\ ~inStack[j]
                              THEN "stale" ELSE base[j]]

GHExec ==
  /\ job.pr # 0
  /\ LET p == job.pr
         shaOK == (head[p] = job.sha) \/ ~ShaAtExec
         srvOK == (checked[p] = head[p]) \/ ~ServerChecks
         below == {i \in PRs : i <= p /\ st[i] = "open"}
     IN IF ~shaOK \/ ~srvOK
          THEN /\ job' = NoJob
               /\ UNCHANGED <<st, base, needRe, needRb, mainHas, info, mainTip>>
          ELSE /\ job' = NoJob
               /\ \/ (base[p] = "main" /\ Merged({p}, "main"))
                  \/ (base[p] = "prev" /\ inStack[p] /\ st[p - 1] = "open"
                      /\ Merged(below, "main"))       \* merges every open PR below too
                  \/ (base[p] = "prev" /\ ~(inStack[p] /\ st[p - 1] = "open")
                      /\ Merged({p}, "stale"))        \* lands in the old branch, not main
                  \/ (base[p] = "stale" /\ Merged({p}, "stale"))
  /\ UNCHANGED <<inStack, head, diff, checked, reviewed, tested, agPR, agHead>>

(* Terminal stuttering *)
Done == (\A i \in PRs: st[i] = "merged") /\ UNCHANGED vars

Next == Done \/ GHExec \/ AgPut \/ OtherPush
        \/ \E i \in PRs: CI(i) \/ Review(i) \/ Fix(i) \/ GHRetarget(i) \/ GHRebase(i)
                         \/ LeaveStack(i) \/ AgManualRetarget(i) \/ AgRead(i)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
(* S1: whatever merged had its required checks passed on the merged head. *)
MergedChecked == \A i \in PRs: st[i] = "merged" => info[i].chk

(* S2: whatever merged had its diff reviewed. *)
MergedReviewed == \A i \in PRs: st[i] = "merged" => info[i].rev

(* S3: a PR that shows as merged has its commits in main. *)
MergedInMain == \A i \in PRs: st[i] = "merged" => i \in mainHas

(* S4 (documented): the merged head was tested against the main it joined. *)
MergedFresh == \A i \in PRs: st[i] = "merged" => info[i].fresh

=============================================================================
