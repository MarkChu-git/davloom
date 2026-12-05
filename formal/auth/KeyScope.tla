------------------------------- MODULE KeyScope -------------------------------
(***************************************************************************)
(* Machine 2: an API Key limited to Mounts, against Mount creation,        *)
(* renaming and removal.                                                   *)
(*                                                                         *)
(* A key names its Mounts BY NAME (metadata.paths = ["/files/a"]).         *)
(*   createKey            packages/core/src/instance.ts:482-533            *)
(*       reads mounts.list() (:499-507), requires every named Mount to     *)
(*       exist, THEN identity.createApiKey (:516): two separate awaits     *)
(*   removeMount          instance.ts:759-765                              *)
(*   renameMount          instance.ts:748-757                              *)
(*       both call ensureNoKeyLimitedTo (:735-746): mounts.list() to find  *)
(*       the Mount's name, then apiKeys.list(), then fail MountInUse; the  *)
(*       write (records.mounts.remove / rename, repositories.ts:164-180)   *)
(*       is a LATER statement. No transaction, no lock between them.       *)
(*   createMount          instance.ts:720-727: name uniqueness is the SQL  *)
(*       UNIQUE index (schema.ts mounts.name); it does not look at keys.   *)
(*                                                                         *)
(* The comment at instance.ts:503-504 states the harm: a key that names a  *)
(* name no Mount has "would reach whichever Mount takes that name later".  *)
(*                                                                         *)
(* Request interleaving: the Dashboard may have two tabs, or a script, so  *)
(* each admin request is an independent actor; Workers isolates run them   *)
(* concurrently. Atomic = TRUE models the fix (check and write as ONE      *)
(* statement, e.g. DELETE ... WHERE NOT EXISTS (SELECT 1 FROM apikey ...)).*)
(*                                                                         *)
(* Abstracted away: access level, expiry, path inside a Mount (only the    *)
(* Mount name decides which Mount a key can reach), step-up (every actor   *)
(* here is a step-up action, all inside one fresh window), the "broken"    *)
(* scope branch (fail-closed, covered by KeyUse notes in the README).      *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Atomic,          \* TRUE: check-and-write are one step (the fix)
    CheckOnCreate,   \* createKey requires the named Mount to exist (instance.ts:499-509)
    CheckOnChange    \* rename/remove consult the keys (ensureNoKeyLimitedTo)

NONE == "none"
Names == {"a", "b"}
Ids == {1, 2}

VARIABLES
    mname,   \* mname[id] = the Mount's name, or NONE when the row does not exist
    keys,    \* set of [scope |-> set of names, intended |-> set of mount ids]
    pc,      \* program counter of each request actor
    seen     \* what each actor read: a function from actor to a snapshot

Actors == {"createKey", "remove", "rename", "createMount"}
vars == <<mname, keys, pc, seen>>

Init ==
    /\ mname = [i \in Ids |-> IF i = 1 THEN "a" ELSE NONE]
    /\ keys = {}
    /\ pc = [x \in Actors |-> "start"]
    /\ seen = [ck |-> [i \in Ids |-> NONE], rm |-> NONE, rn |-> NONE]

Live == {i \in Ids : mname[i] # NONE}
LimitedTo(n) == \E k \in keys : n \in k.scope

Done(x) == pc' = [pc EXCEPT ![x] = "done"]
Goto(x, s) == pc' = [pc EXCEPT ![x] = s]

(* createKey: scope {"a"}.  c0 = mounts.list(); c1 = createApiKey. *)
CK0 == /\ pc["createKey"] = "start"
       /\ IF Atomic
            THEN \* read and insert in one step
                 /\ \/ /\ (~CheckOnCreate) \/ ("a" \in {mname[i] : i \in Live})
                       /\ keys' = keys \union {[scope |-> {"a"},
                                                intended |-> {i \in Live : mname[i] = "a"}]}
                    \/ /\ CheckOnCreate /\ "a" \notin {mname[i] : i \in Live}
                       /\ UNCHANGED keys
                 /\ Done("createKey") /\ UNCHANGED <<mname, seen>>
            ELSE /\ seen' = [seen EXCEPT !.ck = [i \in Ids |-> mname[i]]]
                 /\ Goto("createKey", "c1") /\ UNCHANGED <<mname, keys>>
CK1 == /\ pc["createKey"] = "c1"
       /\ LET snap == seen.ck
              exists == \E i \in Ids : snap[i] = "a"
          IN IF CheckOnCreate /\ ~exists
               THEN UNCHANGED keys                         \* InvalidInput(paths)
               ELSE keys' = keys \union {[scope |-> {"a"},
                                          intended |-> {i \in Ids : snap[i] = "a"}]}
       /\ Done("createKey") /\ UNCHANGED <<mname, seen>>

(* removeMount(1): r0 = mounts.list() (find the name), r1 = apiKeys.list() + decide, r2 = DELETE. *)
RM0 == /\ pc["remove"] = "start"
       /\ IF Atomic
            THEN /\ \/ /\ mname[1] # NONE /\ ~(CheckOnChange /\ LimitedTo(mname[1]))
                       /\ mname' = [mname EXCEPT ![1] = NONE]
                    \/ /\ mname[1] = NONE \/ (CheckOnChange /\ LimitedTo(mname[1]))
                       /\ UNCHANGED mname
                 /\ Done("remove") /\ UNCHANGED <<keys, seen>>
            ELSE /\ seen' = [seen EXCEPT !.rm = mname[1]]
                 /\ Goto("remove", "r1") /\ UNCHANGED <<mname, keys>>
RM1 == /\ pc["remove"] = "r1"
       /\ IF seen.rm = NONE \/ (CheckOnChange /\ LimitedTo(seen.rm))
            THEN Done("remove")                              \* NotFound / MountInUse
            ELSE Goto("remove", "r2")
       /\ UNCHANGED <<mname, keys, seen>>
RM2 == /\ pc["remove"] = "r2"
       /\ mname' = [mname EXCEPT ![1] = NONE]               \* DELETE FROM mounts WHERE id = 1
       /\ Done("remove") /\ UNCHANGED <<keys, seen>>

(* renameMount(1 -> "b"): same three steps; the UPDATE fails on the UNIQUE index. *)
RN0 == /\ pc["rename"] = "start"
       /\ IF Atomic
            THEN /\ \/ /\ mname[1] # NONE /\ ~(CheckOnChange /\ LimitedTo(mname[1]))
                       /\ "b" \notin {mname[i] : i \in Live}
                       /\ mname' = [mname EXCEPT ![1] = "b"]
                    \/ /\ \/ mname[1] = NONE
                          \/ (CheckOnChange /\ LimitedTo(mname[1]))
                          \/ "b" \in {mname[i] : i \in Live}
                       /\ UNCHANGED mname
                 /\ Done("rename") /\ UNCHANGED <<keys, seen>>
            ELSE /\ seen' = [seen EXCEPT !.rn = mname[1]]
                 /\ Goto("rename", "n1") /\ UNCHANGED <<mname, keys>>
RN1 == /\ pc["rename"] = "n1"
       /\ IF seen.rn = NONE \/ (CheckOnChange /\ LimitedTo(seen.rn))
            THEN Done("rename")
            ELSE Goto("rename", "n2")
       /\ UNCHANGED <<mname, keys, seen>>
RN2 == /\ pc["rename"] = "n2"
       /\ IF mname[1] # NONE /\ "b" \notin {mname[i] : i \in Live}
            THEN mname' = [mname EXCEPT ![1] = "b"]
            ELSE UNCHANGED mname                             \* UNIQUE failed / row gone
       /\ Done("rename") /\ UNCHANGED <<keys, seen>>

(* createMount("a") with id 2: ONE INSERT; the UNIQUE index on name is its only check. *)
CM0 == /\ pc["createMount"] = "start"
       /\ IF "a" \notin {mname[i] : i \in Live}
            THEN mname' = [mname EXCEPT ![2] = "a"]
            ELSE UNCHANGED mname
       /\ Done("createMount") /\ UNCHANGED <<keys, seen>>

Next == \/ CK0 \/ CK1 \/ RM0 \/ RM1 \/ RM2 \/ RN0 \/ RN1 \/ RN2 \/ CM0
        \/ (\A x \in Actors : pc[x] = "done") /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars

(* Row 2 may only be created once, row 1 only renamed to "b" or removed: no row is reused. *)

\* The harm: a key limited to Mount X reaches a Mount that was not X when the key was made.
NoForeignReach ==
    \A k \in keys : \A i \in Live : mname[i] \in k.scope => i \in k.intended

\* A key never names a Mount name that no Mount has, once all requests have finished
\* (the dangling state that makes the harm possible later).
NoDanglingScope ==
    (\A x \in Actors : pc[x] = "done") =>
        \A k \in keys : \A n \in k.scope : n \in {mname[i] : i \in Live}

=============================================================================
