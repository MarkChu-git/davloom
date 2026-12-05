------------------------------ MODULE m1e_shared_vs_exclusive_allowed ------------------------------
(***************************************************************************)
(* Machine 1: the life of a WebDAV lock in the lock store.                 *)
(*   free -> held -> refreshed* -> {expired | unlocked | removed by tree}  *)
(*                                                                         *)
(* Code modeled                                                            *)
(*   packages/webdav/src/locks.ts:57-66   placeOf, covers, refuses (the    *)
(*        TypeScript wrappers of the proven laws lock_covers_exact and     *)
(*        lock_refuses_exact in packages/laws/src/locks.bend:43-70)        *)
(*   apps/api/src/locks.ts:23-61          createSqlLockStore               *)
(*   packages/database/src/repositories.ts:226-293  locks.find,            *)
(*        createIfFree (one INSERT ... WHERE NOT EXISTS statement),        *)
(*        refresh, remove, removeTree, purge                               *)
(*   packages/webdav/src/handler.ts:817-880 LOCK (create, refresh) and     *)
(*        :882-893 UNLOCK                                                  *)
(*                                                                         *)
(* One TLA+ step = one SQL statement (D1 runs each statement atomically).  *)
(* The conflict test in the guard of CreateIfFree is written the way the   *)
(* SQL writes it (root equal | ancestor with depth infinity | new lock is  *)
(* infinity and root strictly under it).  The invariants use an            *)
(* INDEPENDENT statement of RFC 4918 section 6.1 / 7.4, so a wrong guard   *)
(* shows up as a violation instead of agreeing with itself.                *)
(*                                                                         *)
(* Abstracted away: owners, XML, the 'Second-N' header grammar (TTL is a   *)
(* number of ticks), authorization (mayLock), the handler's clock being    *)
(* read before the SQL statement runs (see README: stale clock), and the   *)
(* Root path "" as a lock root (it behaves as one more ancestor).          *)
(*                                                                         *)
(* Constant NonAtomicCreate = TRUE models the mutant where the conflict    *)
(* check and the insert are two statements (what the in-memory store      *)
(* would be if awaits sat between them); the real SQL store is atomic.     *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS MaxTime, TTL, MaxTokens, NonAtomicCreate, DropBelowClause, DropRefreshGuard

Paths == {"Root", "D", "F", "E"}          \* Root > D > F, Root > E
Under(x, p) == (p = "Root" /\ x # "Root") \/ (p = "D" /\ x = "F")   \* x strictly under p
Within(x, p) == x = p \/ Under(x, p)

Depths == {"0", "inf"}
Scopes == {"excl", "shared"}

VARIABLES locks, now, nextTok, pending

vars == <<locks, now, nextTok, pending>>

Live(l) == l.exp > now

\* ---- the laws (locks.bend) as wrapped by locks.ts: place of a root seen from a path
Place(root, path) ==
  IF root = path THEN "same"
  ELSE IF Under(path, root) THEN "above"       \* root is an ancestor of path
  ELSE IF Under(root, path) THEN "below"
  ELSE "apart"

LawCovers(depth, place, desc) ==
  CASE place = "same"  -> TRUE
    [] place = "above" -> depth = "inf"
    [] place = "below" -> desc
    [] OTHER           -> FALSE

Conflicts(sa, sb) == ~(sa = "shared" /\ sb = "shared")

LawRefuses(held, new) ==
  LawCovers(held.depth, Place(held.root, new.root), new.depth = "inf")
    /\ Conflicts(held.scope, new.scope)

\* ---- the SQL of createIfFree (repositories.ts:253-262)
SqlConflicting(row, new) ==
  /\ row.exp > now
  /\ \/ row.root = new.root
     \/ (row.depth = "inf" /\ Under(new.root, row.root))                 \* root in ancestors
     \/ (~DropBelowClause /\ new.depth = "inf" /\ Under(row.root, new.root))  \* strictlyUnder
  /\ (new.scope = "excl" /\ row.scope = "excl")

\* ---- the SQL of covering (apps/api/src/locks.ts:25-37 over repositories.ts find)
Ancestors(p) == {x \in Paths : x = p \/ Under(p, x)}     \* ancestors(path) includes the path itself
SqlFetched(path, desc) ==
  {l \in locks : Live(l) /\ (l.root \in Ancestors(path) \/ (desc /\ Under(l.root, path)))}
SqlCovering(path, desc) ==
  {l \in SqlFetched(path, desc) :
     \/ l.root = path
     \/ l.depth = "inf"
     \/ (desc /\ Under(l.root, path))}                       \* lock.root.length > path.length

AllLocksShape == [tok : 1..MaxTokens, root : Paths \ {"Root"}, depth : Depths, scope : Scopes,
                  exp : 0..(MaxTime + TTL)]

\* The oracle: RFC 4918 s6.1 (exclusive excludes all) and s7.4 / 9.10.6 (a depth-infinity lock
\* extends to the whole tree). Stated without the Place/Covers vocabulary.
RfcConflict(a, b) ==
  /\ Conflicts(a.scope, b.scope)
  /\ \/ a.root = b.root
     \/ (a.depth = "inf" /\ Under(b.root, a.root))
     \/ (b.depth = "inf" /\ Under(a.root, b.root))

\* ---- covers/ refuses agree with the independent statement, for every lock shape (checked once)
ASSUME \A p \in Paths \ {"Root"}, d \in Depths, desc \in BOOLEAN, r \in Paths \ {"Root"}, dd \in Depths :
         LawCovers(dd, Place(r, p), desc) =
           (r = p \/ (dd = "inf" /\ Under(p, r)) \/ (desc /\ Under(r, p)))

Init == /\ locks = {} /\ now = 0 /\ nextTok = 1 /\ pending = {}

Tick == /\ now < MaxTime /\ now' = now + 1 /\ UNCHANGED <<locks, nextTok, pending>>

\* purge: DELETE ... WHERE expires_at <= now  (repositories.ts:290-293)
Purge == /\ \E l \in locks : ~Live(l)
         /\ locks' = {l \in locks : Live(l)} /\ UNCHANGED <<now, nextTok, pending>>

NewLock(root, depth, scope, ttl) ==
  [tok |-> nextTok, root |-> root, depth |-> depth, scope |-> scope, exp |-> now + ttl]

\* INSERT ... SELECT ... WHERE NOT EXISTS (conflicting)  -- one statement
CreateIfFree ==
  /\ ~NonAtomicCreate
  /\ nextTok <= MaxTokens
  /\ \E root \in Paths \ {"Root"}, depth \in Depths, scope \in Scopes :
       LET new == NewLock(root, depth, scope, TTL)
       IN /\ ~(\E row \in locks : SqlConflicting(row, new))
          /\ locks' = locks \cup {new} /\ nextTok' = nextTok + 1
  /\ UNCHANGED <<now, pending>>

\* Mutant shape: the check and the insert are separate steps.
CheckThenInsert_Check ==
  /\ NonAtomicCreate /\ nextTok <= MaxTokens
  /\ \E root \in Paths \ {"Root"}, depth \in Depths, scope \in Scopes :
       LET new == NewLock(root, depth, scope, TTL)
       IN /\ ~(\E row \in locks : SqlConflicting(row, new))
          /\ pending' = pending \cup {new}
  /\ UNCHANGED <<locks, now, nextTok>>
CheckThenInsert_Insert ==
  /\ NonAtomicCreate /\ \E new \in pending :
       /\ locks' = locks \cup {new} /\ pending' = pending \ {new}
       /\ nextTok' = nextTok + 1
  /\ UNCHANGED now

\* UPDATE ... SET timeout, expires_at WHERE token = ? AND expires_at > now  (repositories.ts:270-277)
Refresh ==
  /\ \E l \in locks, ttl \in 1..TTL :
       /\ (DropRefreshGuard \/ Live(l))
       /\ locks' = (locks \ {l}) \cup {[l EXCEPT !.exp = now + ttl]}
  /\ UNCHANGED <<now, nextTok, pending>>

\* DELETE ... WHERE token = ?  (UNLOCK; handler.ts:882-893)
Unlock == /\ \E l \in locks : locks' = locks \ {l}
          /\ UNCHANGED <<now, nextTok, pending>>

\* removeTree(path): DELETE ... WHERE root = ? OR root strictly under ?  (DELETE and MOVE cleanup)
RemoveTree == /\ \E p \in Paths \ {"Root"} : locks' = {l \in locks : ~Within(l.root, p)}
              /\ UNCHANGED <<now, nextTok, pending>>

Next == Tick \/ Purge \/ CreateIfFree \/ CheckThenInsert_Check \/ CheckThenInsert_Insert
        \/ Refresh \/ Unlock \/ RemoveTree

Spec == Init /\ [][Next]_vars

\* ------------------------------------------------------------------ properties
TypeOK == /\ locks \subseteq AllLocksShape /\ now \in 0..MaxTime

\* PRD s13 Phase 5: "conflicting locks never exist at once"  (RFC 4918 s6.1, s7.4)
NoConflictingLocks ==
  \A a, b \in locks : (a # b /\ Live(a) /\ Live(b)) => ~RfcConflict(a, b)

TokensUnique == \A a, b \in locks : a.tok = b.tok => a = b

\* a lock that has run out stays out: no step makes a dead lock live
NoResurrection ==
  [][\A l \in locks : ~Live(l) => \A l2 \in locks' : l2.tok = l.tok => ~(l2.exp > now')]_vars

\* the SQL covering() (what the handler's write gate reads) equals the law's covers over the
\* live locks, for every path and both values of `descendants`
CoveringMatchesLaw ==
  \A p \in Paths \ {"Root"}, desc \in BOOLEAN :
    SqlCovering(p, desc) =
      {l \in locks : Live(l) /\ LawCovers(l.depth, Place(l.root, p), desc)}
=============================================================================
