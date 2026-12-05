------------------------ MODULE PutPrecondition ------------------------
(***************************************************************************)
(* Machine 5: a proven decision applied to a stale snapshot.               *)
(* Two clients send `PUT /f` with `If-None-Match: *` (create only).        *)
(*                                                                         *)
(* Models                                                                  *)
(*  packages/webdav/src/handler.ts:514-516  `entry = await stat(path)`,    *)
(*    `preconditions(request, entry, false)` -> evaluatePreconditions      *)
(*    (packages/laws, law preconditions_in_rfc_order) on that snapshot;    *)
(*  :532-535 `storage.write(path, body, {size, contentType})` -- a later,  *)
(*    separate storage call. packages/core/src/storage.ts has no           *)
(*    conditional-write option (grep ifMatch|ifNoneMatch|createOnly: none). *)
(*  RFC 9110 §13.1: a server MUST evaluate the preconditions immediately    *)
(*  before applying the method; the check and the write must be atomic.    *)
(* Abstraction: the storage is one file; each storage call is atomic (the  *)
(* Durable Object serializes calls; S3 does not, which only makes it worse).*)
(* AtomicWrite = TRUE is the repair: the condition travels into the write. *)
(***************************************************************************)
EXTENDS Naturals
CONSTANT AtomicWrite
VARIABLES file, pc, seen, res
vars == <<file, pc, seen, res>>
Clients == {1, 2}
Init == file = 0 /\ pc = [c \in Clients |-> "start"] /\ seen = [c \in Clients |-> 0]
        /\ res = [c \in Clients |-> 0]

Stat(c) == /\ pc[c] = "start"
           /\ seen' = [seen EXCEPT ![c] = file] /\ pc' = [pc EXCEPT ![c] = "statted"]
           /\ UNCHANGED <<file, res>>

(* handler.ts:515-516: If-None-Match: * fails when the snapshot shows a file. *)
Decide(c) == /\ pc[c] = "statted"
             /\ IF seen[c] # 0
                  THEN (res' = [res EXCEPT ![c] = 412] /\ pc' = [pc EXCEPT ![c] = "done"])
                  ELSE (res' = res /\ pc' = [pc EXCEPT ![c] = "ready"])
             /\ UNCHANGED <<file, seen>>

Write(c) == /\ pc[c] = "ready"
            /\ IF AtomicWrite /\ file # 0
                 THEN (res' = [res EXCEPT ![c] = 412] /\ UNCHANGED file)
                 ELSE (res' = [res EXCEPT ![c] = IF file = 0 THEN 201 ELSE 204] /\ file' = c)
            /\ pc' = [pc EXCEPT ![c] = "done"] /\ UNCHANGED seen

Quiescent == (\A c \in Clients: pc[c] = "done") /\ UNCHANGED vars
Next == Quiescent \/ \E c \in Clients: Stat(c) \/ Decide(c) \/ Write(c)
Spec == Init /\ [][Next]_vars

(* With If-None-Match: * on both requests at most one may succeed. *)
OneCreator == ~(res[1] \in {201, 204} /\ res[2] \in {201, 204})
=============================================================================
