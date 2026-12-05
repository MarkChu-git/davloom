-------------------------------- MODULE Audit_AuditedTwice ---------------------------------
(***************************************************************************)
(* Machine 6: a sensitive action and its audit record.                     *)
(*                                                                         *)
(*   API routes (apps/api/src/app.ts), e.g. POST /api/keys (:736-751):     *)
(*       Effect.tap(createKey(...), () => audit(request, {action: ...}))   *)
(*       -> the audit write runs AFTER the action committed, only when it  *)
(*       succeeded; a failed action writes nothing (except the sign-in,    *)
(*       registration, import and step-up failures, which are audited      *)
(*       on purpose: app.ts:654, :674, :693 tapError).                     *)
(*   Better Auth paths: authRoute (app.ts:524-547): the response is made   *)
(*       FIRST (authHandler), then authAuditEntry, then audit().           *)
(*   recordAudit (packages/core/src/audit.ts:92-110): one D1/SQLite write,*)
(*       and a failing write is logged and swallowed: "The trail never     *)
(*       fails what it records".                                           *)
(*                                                                         *)
(* The model: a request commits its action, then writes its audit row,     *)
(* then answers. The environment may (a) fail the audit write, (b) kill    *)
(* the process between commit and audit, (c) lose the answer so that the   *)
(* client retries as a NEW request. `AuditFirst` is the wrong order        *)
(* (audit, then act), as a mutation.                                       *)
(*                                                                         *)
(* Abstracted away: which action, who the target is, the 90-day pruning,   *)
(* the counted `webdav.auth` events (audit.ts:145-247, they are batched    *)
(* on purpose and lose counts on a crash by design).                       *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Reqs, FaultsPossible, AuditFirst

VARIABLES committed, audits, pc

vars == <<committed, audits, pc>>

Init == /\ committed = {} /\ audits = [r \in Reqs |-> 0] /\ pc = [r \in Reqs |-> "new"]

Commit(r) == /\ pc[r] = "new" /\ ~AuditFirst
    /\ committed' = committed \union {r} /\ pc' = [pc EXCEPT ![r] = "committed"]
    /\ UNCHANGED audits
\* the write of the audit row (one statement), or the swallowed failure of that write
Audit(r) == /\ pc[r] = "committed" /\ ~AuditFirst
    /\ \/ audits' = [audits EXCEPT ![r] = @ + 2]
       \/ /\ FaultsPossible /\ UNCHANGED audits       \* write failed: logged, swallowed
    /\ pc' = [pc EXCEPT ![r] = "done"] /\ UNCHANGED committed
Crash(r) == /\ FaultsPossible /\ pc[r] = "committed" /\ ~AuditFirst   \* killed before the audit write
    /\ pc' = [pc EXCEPT ![r] = "done"] /\ UNCHANGED <<committed, audits>>

\* the mutated order: audit first, then act (the action may then fail or be killed)
AuditA(r) == /\ AuditFirst /\ pc[r] = "new"
    /\ audits' = [audits EXCEPT ![r] = @ + 1] /\ pc' = [pc EXCEPT ![r] = "audited"]
    /\ UNCHANGED committed
ActA(r) == /\ AuditFirst /\ pc[r] = "audited"
    /\ \/ committed' = committed \union {r}
       \/ /\ FaultsPossible /\ UNCHANGED committed    \* the action failed after its audit row
    /\ pc' = [pc EXCEPT ![r] = "done"] /\ UNCHANGED audits

Next == (\E r \in Reqs : Commit(r) \/ Audit(r) \/ Crash(r) \/ AuditA(r) \/ ActA(r))
        \/ ((\A r \in Reqs : pc[r] = "done") /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

\* U1. No audit row for an action that did not happen.
NoPhantomAudit == \A r \in Reqs : audits[r] > 0 => r \in committed

\* U2. A request is audited at most once (a retry is a new request with its own row).
AtMostOnce == \A r \in Reqs : audits[r] <= 1

\* U3. Every committed action is audited. NOT guaranteed with faults: accepted, audit.ts:92-94.
CommittedIsAudited == (\A r \in Reqs : pc[r] = "done") => \A r \in committed : audits[r] = 1

=============================================================================
