---------------------------- MODULE m2b_delete_skips_member_locks ----------------------------
(***************************************************************************)
(* Machine 2: concurrent WebDAV requests against the lock store and the    *)
(* storage backend.  A request is NOT one atomic step: the handler reads   *)
(* the world, checks locks and preconditions, and only later calls the     *)
(* storage; for DELETE and MOVE it removes the locks in a third step.      *)
(*                                                                         *)
(* Code modeled (packages/webdav/src/handler.ts)                           *)
(*   checkLocks            :218-236   covering() read, gate, 423           *)
(*   put                   :503-537   stat -> preconditions -> evaluateIf  *)
(*                                    -> checkLocks -> storage.write       *)
(*   mkcol                 :539-556                                        *)
(*   remove (DELETE)       :558-583   checkLocks -> storage.remove ->      *)
(*                                    locks.removeTree(path)               *)
(*   transfer (MOVE)       :585-624   checkLocks (src, dst) ->             *)
(*                                    storage.move -> removeTree(src)      *)
(*   lock                  :800-880   conflict check -> stat -> write empty*)
(*                                    resource (ifAbsent) -> store.create  *)
(*   refresh, unlock       :806-826, :882-893                              *)
(* and the lock store of LockStore.tla, whose statements are atomic here.  *)
(*                                                                         *)
(* The storage backend's own operations (write, remove, move) are atomic:  *)
(* the Durable Object adapter runs each in one transaction, and the        *)
(* storage contract tests (packages/core/src/testing/storage-contract.ts   *)
(* "at once") demand it.  The lock store and the storage backend are two   *)
(* different systems (D1 vs Durable Object / R2), so there is NO           *)
(* transaction across them: that gap is what this model is about.          *)
(*                                                                         *)
(* Constants                                                               *)
(*   Serial = TRUE   at most one request is in flight (the reference       *)
(*                   behaviour: every property must hold)                  *)
(*   Serial = FALSE  the real Workers runtime: requests interleave         *)
(*   CleanupMayFail  locks.removeTree may fail after the storage op        *)
(*                   succeeded (D1 error): the handler then answers 5xx    *)
(*   UseIfAbsent     PUT with If-None-Match:* passes ifAbsent to storage   *)
(*                   (storage supports it: WriteOptions.ifAbsent) - the    *)
(*                   FIX variant of the code                               *)
(*   RemoveDestLocks MOVE also removes locks under the overwritten         *)
(*                   destination (the FIX variant)                         *)
(*   CleanupScoped   removeTree removes only locks granted before the      *)
(*                   storage call (token counter snapshot): FIX variant    *)
(*                                                                         *)
(* Abstracted away: If-header grammar and its 412/400 outcomes (a client   *)
(* submits a subset of the tokens it holds; submitting an expired token    *)
(* would 412, which only aborts), Depth headers on MOVE/COPY/DELETE, COPY, *)
(* dead properties, authorization, bodies (a PUT is one atomic storage     *)
(* step even though the body streams for a long time: the model is         *)
(* therefore OPTIMISTIC for PUT), the clock being read at several points   *)
(* inside one request (handler.ts calls now() once per read).              *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS Clients, Budget, MaxTime, TTL, MaxTokens,
          Serial, CleanupMayFail, UseIfAbsent, RemoveDestLocks, CleanupScoped, Ops, Scopes

Paths == {"Root", "A", "Ax", "B", "Bx"}
ParentOf(p) == CASE p = "A" -> "Root" [] p = "B" -> "Root" [] p = "Ax" -> "A" [] p = "Bx" -> "B" [] OTHER -> "Root"
Under(x, p) == (p = "Root" /\ x # "Root") \/ (p = "A" /\ x = "Ax") \/ (p = "B" /\ x = "Bx")
Within(x, p) == x = p \/ Under(x, p)

VARIABLES exists, ver, locks, nextTok, now, pc, req, sub, known, made, budget, bad, snapTok

vars == <<exists, ver, locks, nextTok, now, pc, req, sub, known, made, budget, bad, snapTok>>

Live(l) == l.exp > now

\* --------------------------------------------------------------- lock laws (see LockStore.tla)
Place(root, path) ==
  IF root = path THEN "same" ELSE IF Under(path, root) THEN "above"
  ELSE IF Under(root, path) THEN "below" ELSE "apart"
Covers(l, path, desc) ==
  CASE Place(l.root, path) = "same"  -> TRUE
    [] Place(l.root, path) = "above" -> l.depth = "inf"
    [] Place(l.root, path) = "below" -> desc
    [] OTHER                         -> FALSE
Conflicts(sa, sb) == ~(sa = "shared" /\ sb = "shared")
RfcConflict(a, b) ==
  /\ Conflicts(a.scope, b.scope)
  /\ \/ a.root = b.root
     \/ (a.depth = "inf" /\ Under(b.root, a.root))
     \/ (b.depth = "inf" /\ Under(a.root, b.root))
SqlConflicting(row, new) ==
  /\ Live(row)
  /\ \/ row.root = new.root
     \/ (row.depth = "inf" /\ Under(new.root, row.root))
     \/ (new.depth = "inf" /\ Under(row.root, new.root))
  /\ (new.scope = "excl" \/ row.scope = "excl")

\* --------------------------------------------------------------- requests
Req(op, p, q, depth, scope, cond, want) ==
  [op |-> op, p |-> p, q |-> q, depth |-> depth, scope |-> scope, cond |-> cond, want |-> want]
Reqs ==
  (IF "PUT" \in Ops THEN {Req("PUT", p, "-", "-", "-", "none", 0) : p \in {"Ax", "Bx"}} ELSE {})
  \cup (IF "PUTCOND" \in Ops THEN
          {Req("PUT", "Ax", "-", "-", "-", "match", 0), Req("PUT", "Ax", "-", "-", "-", "absent", 0),
           Req("PUT", "Bx", "-", "-", "-", "absent", 0)} ELSE {})
  \cup (IF "DELETE" \in Ops THEN {Req("DELETE", p, "-", "-", "-", "none", 0) : p \in {"A", "Ax", "B", "Bx"}} ELSE {})
  \cup (IF "MOVE" \in Ops THEN {Req("MOVE", "A", "B", "-", "-", "none", 0), Req("MOVE", "Ax", "Bx", "-", "-", "none", 0)} ELSE {})
  \cup (IF "MKCOL" \in Ops THEN {Req("MKCOL", p, "-", "-", "-", "none", 0) : p \in {"A", "B"}} ELSE {})
  \cup (IF "LOCK" \in Ops THEN
          {Req("LOCK", p, "-", d, s, "none", 0) : p \in {"A", "Ax", "Bx"}, d \in {"0", "inf"}, s \in Scopes} ELSE {})

\* What the handler's checkLocks asks about (handler.ts: put :517-523, mkcol :543-549, remove :568-575,
\* transfer :603-611, lock :865-868).  Pairs <<path, descendants>>.
Needed(r) ==
  CASE r.op = "PUT"    -> IF r.p \in exists THEN {<<r.p, FALSE>>} ELSE {<<r.p, FALSE>>, <<ParentOf(r.p), FALSE>>}
    [] r.op = "MKCOL"  -> {<<r.p, FALSE>>, <<ParentOf(r.p), FALSE>>}
    [] r.op = "DELETE" -> {<<r.p, FALSE>>, <<ParentOf(r.p), FALSE>>}
    [] r.op = "MOVE"   -> {<<r.p, TRUE>>, <<ParentOf(r.p), FALSE>>, <<r.q, TRUE>>, <<ParentOf(r.q), FALSE>>}
    [] r.op = "LOCK"   -> {<<ParentOf(r.p), FALSE>>}
    [] OTHER           -> {}

Blocking(r, S) ==
  {l \in locks : Live(l) /\ l.tok \notin S /\ \E n \in Needed(r) : Covers(l, n[1], n[2])}

\* The ORACLE: what a write lock protects, stated once more from RFC 4918 s7.4/s7.5 as
\* packages/webdav/src/tables/lock-protection-cases.ts states it, so that mutating Needed (the
\* handler's own list) is caught: membership changes of the parent are protected by any lock
\* on it, content by a lock on the resource or a deep lock above, and removing or moving a
\* collection by every lock inside it.
Protected(r) ==
  CASE r.op = "PUT"    -> {<<r.p, FALSE>>} \cup (IF r.p \in exists THEN {} ELSE {<<ParentOf(r.p), FALSE>>})
    [] r.op = "MKCOL"  -> {<<r.p, FALSE>>, <<ParentOf(r.p), FALSE>>}
    [] r.op = "DELETE" -> {<<r.p, TRUE>>, <<ParentOf(r.p), FALSE>>}
    [] r.op = "MOVE"   -> {<<r.p, TRUE>>, <<ParentOf(r.p), FALSE>>, <<r.q, TRUE>>, <<ParentOf(r.q), FALSE>>}
    [] r.op = "LOCK"   -> {<<ParentOf(r.p), FALSE>>}
    [] OTHER           -> {}
Violating(r, S) ==
  {l \in locks : Live(l) /\ l.tok \notin S /\ \E n \in Protected(r) : Covers(l, n[1], n[2])}

\* --------------------------------------------------------------- init
Init ==
  /\ exists = Paths /\ ver = [p \in Paths |-> 0]
  /\ locks = {} /\ nextTok = 1 /\ now = 0
  /\ pc = [c \in Clients |-> "idle"] /\ req = [c \in Clients |-> Req("NONE", "-", "-", "-", "-", "none", 0)]
  /\ sub = [c \in Clients |-> {}] /\ known = [c \in Clients |-> {}] /\ made = [c \in Clients |-> FALSE]
  /\ budget = [c \in Clients |-> Budget] /\ bad = {} /\ snapTok = [c \in Clients |-> 0]

Tick == /\ now < MaxTime /\ now' = now + 1
        /\ UNCHANGED <<exists, ver, locks, nextTok, pc, req, sub, known, made, budget, bad, snapTok>>

Idle(c) == pc[c] = "idle"

\* A request begins: the client picks a request and the subset of its tokens it submits in If.
Start(c) ==
  /\ Idle(c) /\ budget[c] > 0
  /\ (Serial => \A d \in Clients : Idle(d))
  /\ \E r \in Reqs, S \in SUBSET known[c] :
       /\ req' = [req EXCEPT ![c] = r] /\ sub' = [sub EXCEPT ![c] = S]
       /\ pc' = [pc EXCEPT ![c] = "check"] /\ budget' = [budget EXCEPT ![c] = @ - 1]
  /\ UNCHANGED <<exists, ver, locks, nextTok, now, known, made, bad, snapTok>>

Abort(c) == /\ pc' = [pc EXCEPT ![c] = "idle"] /\ made' = [made EXCEPT ![c] = FALSE]

\* Everything the handler reads before it acts.  One step: the reads are separate awaits in the
\* code, but only the gap between this step and the next one matters for the properties.
Check(c) ==
  /\ pc[c] = "check"
  /\ LET r == req[c] S == sub[c]
         blocked == Blocking(r, S) # {}
         okCond == CASE r.cond = "match"  -> r.p \in exists /\ ver[r.p] = r.want
                     [] r.cond = "absent" -> r.p \notin exists
                     [] OTHER             -> TRUE
         lockConflict == \E l \in locks : Live(l) /\ Covers(l, r.p, r.depth = "inf") /\ Conflicts(l.scope, r.scope)
     IN CASE r.op = "PUT" ->
              IF ~okCond \/ blocked \/ (r.p \notin exists /\ ParentOf(r.p) \notin exists)
                THEN Abort(c) ELSE pc' = [pc EXCEPT ![c] = "act"] /\ UNCHANGED made
          [] r.op = "MKCOL" ->
              IF r.p \in exists \/ ParentOf(r.p) \notin exists \/ blocked
                THEN Abort(c) ELSE pc' = [pc EXCEPT ![c] = "act"] /\ UNCHANGED made
          [] r.op = "DELETE" ->
              IF r.p \notin exists \/ blocked THEN Abort(c)
              ELSE pc' = [pc EXCEPT ![c] = "act"] /\ UNCHANGED made
          [] r.op = "MOVE" ->
              IF r.p \notin exists \/ ParentOf(r.q) \notin exists \/ blocked THEN Abort(c)
              ELSE pc' = [pc EXCEPT ![c] = "act"] /\ UNCHANGED made
          [] r.op = "LOCK" ->
              IF lockConflict THEN Abort(c)
              ELSE IF r.p \in exists THEN pc' = [pc EXCEPT ![c] = "create"] /\ UNCHANGED made
              ELSE IF blocked \/ ParentOf(r.p) \notin exists THEN Abort(c)
              ELSE pc' = [pc EXCEPT ![c] = "lockwrite"] /\ UNCHANGED made
          [] OTHER -> Abort(c)
  /\ UNCHANGED <<exists, ver, locks, nextTok, now, req, sub, known, budget, bad, snapTok>>

\* The storage call.  `oracle` is the property: at this instant no unexpired lock that covers what
\* the call changes is one whose token the request did not submit.
Img(x, p, q) == IF x = p THEN q ELSE IF p = "A" /\ q = "B" /\ x = "Ax" THEN "Bx" ELSE x
Act(c) ==
  /\ pc[c] = "act"
  /\ LET r == req[c] S == sub[c]
         wul == Violating(r, S) # {}
         matchBad == r.cond = "match" /\ ~(r.p \in exists /\ ver[r.p] = r.want)
         absentBad == r.cond = "absent" /\ r.p \in exists /\ ~UseIfAbsent
         tagged == bad \cup (IF wul THEN {"writeUnderLock"} ELSE {})
                       \cup (IF r.op = "PUT" /\ matchBad THEN {"ifMatchPut"} ELSE {})
                       \cup (IF r.op = "PUT" /\ absentBad THEN {"ifNoneMatchPut"} ELSE {})
     IN /\ bad' = tagged
        /\ CASE r.op = "PUT" ->
                 IF ParentOf(r.p) \notin exists \/ (UseIfAbsent /\ r.cond = "absent" /\ r.p \in exists)
                   THEN /\ UNCHANGED <<exists, ver>> /\ pc' = [pc EXCEPT ![c] = "idle"]
                   ELSE /\ exists' = exists \cup {r.p} /\ ver' = [ver EXCEPT ![r.p] = @ + 1]
                        /\ pc' = [pc EXCEPT ![c] = "idle"]
              [] r.op = "MKCOL" ->
                 IF r.p \in exists \/ ParentOf(r.p) \notin exists
                   THEN /\ UNCHANGED <<exists, ver>> /\ pc' = [pc EXCEPT ![c] = "idle"]
                   ELSE /\ exists' = exists \cup {r.p} /\ UNCHANGED ver
                        /\ pc' = [pc EXCEPT ![c] = "idle"]
              [] r.op = "DELETE" ->
                 IF r.p \notin exists
                   THEN /\ UNCHANGED <<exists, ver>> /\ pc' = [pc EXCEPT ![c] = "idle"]
                   ELSE /\ exists' = {x \in exists : ~Within(x, r.p)} /\ UNCHANGED ver
                        /\ pc' = [pc EXCEPT ![c] = "cleanup"]
              [] r.op = "MOVE" ->
                 IF r.p \notin exists \/ ParentOf(r.q) \notin exists
                   THEN /\ UNCHANGED <<exists, ver>> /\ pc' = [pc EXCEPT ![c] = "idle"]
                   ELSE /\ exists' = ({x \in exists : ~Within(x, r.p) /\ ~Within(x, r.q)})
                                     \cup {Img(x, r.p, r.q) : x \in {y \in exists : Within(y, r.p)}}
                        /\ ver' = [ver EXCEPT ![r.q] = @ + 1]
                        /\ pc' = [pc EXCEPT ![c] = "cleanup"]
              [] OTHER -> UNCHANGED <<exists, ver, pc>>
  /\ snapTok' = [snapTok EXCEPT ![c] = nextTok]
  /\ UNCHANGED <<locks, nextTok, now, req, sub, known, made, budget>>

\* locks.removeTree after a successful DELETE or MOVE (handler.ts :579, :622).
Cleanup(c) ==
  /\ pc[c] = "cleanup"
  /\ LET r == req[c]
         gone == {l \in locks : Within(l.root, r.p) /\ (~CleanupScoped \/ l.tok < snapTok[c])}
         \* a lock granted AFTER the storage call belongs to a later incarnation of the path
         \* (LOCK of the now-unmapped URL creates the resource again): removing it loses a live lock
         lost == {l \in gone : Live(l) /\ l.tok >= snapTok[c]}
         \* FIX variant: MOVE overwrote the destination, its locks go too
         destGone == IF r.op = "MOVE" /\ RemoveDestLocks THEN {l \in locks : Within(l.root, r.q) /\ l.root \notin exists} ELSE {}
     IN /\ \/ /\ locks' = locks \ (gone \cup destGone)
              /\ bad' = bad \cup (IF lost # {} THEN {"lostLock"} ELSE {})
           \/ /\ CleanupMayFail /\ UNCHANGED <<locks, bad>>
        /\ pc' = [pc EXCEPT ![c] = "idle"]
  /\ UNCHANGED <<exists, ver, nextTok, now, req, sub, known, made, budget, snapTok>>

\* LOCK of an unmapped URL: write an empty resource, ifAbsent (handler.ts :860-876).
LockWrite(c) ==
  /\ pc[c] = "lockwrite"
  /\ LET r == req[c]
         wul == Violating(r, sub[c]) # {}
     IN /\ bad' = bad \cup (IF wul THEN {"writeUnderLock"} ELSE {})
        /\ IF ParentOf(r.p) \notin exists
             THEN /\ Abort(c) /\ UNCHANGED <<exists, ver>>
             ELSE IF r.p \in exists
               THEN /\ pc' = [pc EXCEPT ![c] = "create"] /\ UNCHANGED <<exists, ver, made>>
               ELSE /\ exists' = exists \cup {r.p} /\ ver' = [ver EXCEPT ![r.p] = @ + 1]
                    /\ made' = [made EXCEPT ![c] = TRUE] /\ pc' = [pc EXCEPT ![c] = "create"]
  /\ UNCHANGED <<locks, nextTok, now, req, sub, known, budget, snapTok>>

\* store.create: one INSERT ... WHERE NOT EXISTS (repositories.ts :263-267).
LockCreate(c) ==
  /\ pc[c] = "create"
  /\ LET r == req[c]
         new == [tok |-> nextTok, root |-> r.p, depth |-> r.depth, scope |-> r.scope, exp |-> now + TTL]
     IN IF (\E row \in locks : SqlConflicting(row, new)) \/ nextTok > MaxTokens
          THEN /\ Abort(c)
               \* a refused LOCK that had created the resource leaves it behind
               /\ bad' = bad \cup (IF made[c] THEN {"refusedLockLeavesResource"} ELSE {})
               /\ UNCHANGED <<locks, nextTok, known>>
          ELSE /\ locks' = locks \cup {new} /\ nextTok' = nextTok + 1
               /\ known' = [known EXCEPT ![c] = @ \cup {nextTok}]
               /\ pc' = [pc EXCEPT ![c] = "idle"] /\ made' = [made EXCEPT ![c] = FALSE] /\ UNCHANGED bad
  /\ UNCHANGED <<exists, ver, now, req, sub, budget, snapTok>>

\* UNLOCK and refresh are single statements on the lock store.
Unlock(c) ==
  /\ Idle(c) /\ (Serial => \A d \in Clients : Idle(d)) /\ "UNLOCK" \in Ops
  /\ \E t \in known[c] : locks' = {l \in locks : l.tok # t}
  /\ UNCHANGED <<exists, ver, nextTok, now, pc, req, sub, known, made, budget, bad, snapTok>>
Refresh(c) ==
  /\ Idle(c) /\ (Serial => \A d \in Clients : Idle(d)) /\ "REFRESH" \in Ops
  /\ \E l \in locks : l.tok \in known[c] /\ Live(l) /\ locks' = (locks \ {l}) \cup {[l EXCEPT !.exp = now + TTL]}
  /\ UNCHANGED <<exists, ver, nextTok, now, pc, req, sub, known, made, budget, bad, snapTok>>

Next == Tick \/ \E c \in Clients : Start(c) \/ Check(c) \/ Act(c) \/ Cleanup(c) \/ LockWrite(c)
                                    \/ LockCreate(c) \/ Unlock(c) \/ Refresh(c)

Spec == Init /\ [][Next]_vars

Sym == Permutations(Clients)

\* ------------------------------------------------------------------ properties
TypeOK == /\ exists \subseteq Paths /\ "Root" \in exists /\ now \in 0..MaxTime

\* The storage model is a tree: every existing path has an existing parent.
TreeShape == \A p \in exists : p # "Root" => ParentOf(p) \in exists

\* PRD s13 Phase 5, first half: a write to a locked resource without its token fails.
NoWriteWithoutToken == "writeUnderLock" \notin bad

\* PRD s13 Phase 5, second half: conflicting locks never exist at once.
NoConflictingLocks == \A a, b \in locks : (a # b /\ Live(a) /\ Live(b)) => ~RfcConflict(a, b)

\* A granted, unexpired, not-unlocked lock is kept: no request removes the lock of a resource that exists.
GrantedLockKept == "lostLock" \notin bad

\* RFC 9110 s13.1.1/13.2: a write whose If-Match / If-None-Match fails must not be performed.
IfMatchPutHolds == "ifMatchPut" \notin bad
IfNoneMatchPutHolds == "ifNoneMatchPut" \notin bad

\* A refused LOCK (423) changes nothing.
RefusedLockChangesNothing == "refusedLockLeavesResource" \notin bad

\* RFC 4918 s7.3/s9.6/s9.9 shape: every unexpired lock is rooted at a resource that exists.
\* (not checked while a DELETE/MOVE has stored but not yet cleaned up its locks: that gap is transient)
NoOrphanLock == (\A c \in Clients : pc[c] # "cleanup") => \A l \in locks : Live(l) => l.root \in exists
=============================================================================
