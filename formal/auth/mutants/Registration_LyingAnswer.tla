------------------------------ MODULE Registration_LyingAnswer ------------------------------
(***************************************************************************)
(* Machine 1: the life of the instance's owner slot: OPEN -> CLOSED once.  *)
(*                                                                         *)
(* Actors run concurrently, each one a request:                            *)
(*   registration  = registerOwner  (packages/core/src/instance.ts:289-377,*)
(*                   -> Identity.registerOwner (packages/auth/src/         *)
(*                      identity.ts:64-100) -> Better Auth sign-up          *)
(*                      (better-auth dist/api/routes/sign-up.mjs:223,241)  *)
(*   import        = importInstance (packages/core/src/archive.ts:313-385) *)
(*                   -> Archive.write (packages/database/src/archive.ts:   *)
(*                      write): ONE atomic batch/transaction              *)
(*                                                                         *)
(* The database guard is the trigger `user_single_owner`                   *)
(*   (packages/database/drizzle/0005_accounts.sql, last statement):        *)
(*   BEFORE INSERT ON user WHEN EXISTS (SELECT 1 FROM user) -> ABORT.      *)
(*                                                                         *)
(* Steps that are ONE indivisible step in the code are one action here:    *)
(*   - users.count() (one SELECT)                                          *)
(*   - the user INSERT (trigger + insert are one statement)                *)
(*   - the whole archive.write batch (one transaction on D1 and Bun)       *)
(* Steps that are separate awaits are separate actions:                    *)
(*   - Better Auth createUser, then linkAccount (sign-up.mjs 223 / 241):   *)
(*     the drizzle adapter is built without `transaction`, so no atomicity *)
(*   - records.mounts.list(), then one remove() per row                    *)
(*   - the default backend, then the default mount                         *)
(*                                                                         *)
(* Abstracted away: field validation (username, password rules, Have I     *)
(* Been Pwned), the cipher, backends vs mounts (one `records` set stands   *)
(* for both: they are listed and removed the same way), real clocks.       *)
(* A failed validation is one of the nondeterministic "refused" exits.     *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, TLC

CONSTANTS
    Regs,          \* registration requests, e.g. {r1, r2}
    Imps,          \* import requests, e.g. {i1}
    TokenRequired, \* DAVLOOM_SETUP_TOKEN is set
    TokenHolders,  \* requests that name the right token
    CrashPossible, \* fault: the process dies between createUser and linkAccount
    OrphanAtStart  \* a record exists before any owner (legacy / hand-made state)

Actors == Regs \union Imps
ASSUME Regs \cap Imps = {} /\ TokenHolders \subseteq Actors

VARIABLES
    users,     \* set of actor ids whose user row exists (SQL table user)
    accounts,  \* set of user ids that have a credential account row
    records,   \* set of <<origin, actor>> rows of backends+mounts
    pc,        \* program counter per actor
    snap,      \* per registration: the rows its list() returned
    res        \* final answer per actor

vars == <<users, accounts, records, pc, snap, res>>

Orphan == <<"orphan", "none">>

Init ==
    /\ users = {} /\ accounts = {}
    /\ records \in IF OrphanAtStart THEN {{Orphan}} ELSE {{}}
    /\ pc = [a \in Actors |-> "start"]
    /\ snap = [a \in Regs |-> {}]
    /\ res = [a \in Actors |-> "pending"]

Finish(a, r) == /\ pc' = [pc EXCEPT ![a] = "done"] /\ res' = [res EXCEPT ![a] = r]

TokenOk(a) == (~TokenRequired) \/ a \in TokenHolders

(* ---- registration: registerOwner, instance.ts ---- *)

\* instance.ts:300  users.count() > 0 -> RegistrationClosed
RCount(a) == /\ pc[a] = "start"
    /\ IF users # {}
         THEN Finish(a, "closed") /\ UNCHANGED <<users, accounts, records, snap>>
         ELSE /\ pc' = [pc EXCEPT ![a] = "token"] /\ UNCHANGED <<users, accounts, records, snap, res>>

\* instance.ts:303  requireSetupToken
RToken(a) == /\ pc[a] = "token"
    /\ IF TokenOk(a)
         THEN /\ pc' = [pc EXCEPT ![a] = "signup"] /\ UNCHANGED <<users, accounts, records, snap, res>>
         ELSE Finish(a, "refused") /\ UNCHANGED <<users, accounts, records, snap>>

\* sign-up.mjs:223  createUser: the trigger and the insert are one statement.
\* A failed field validation also exits here ("refused") before any write.
RSignUp(a) == /\ pc[a] = "signup"
    /\ \/ /\ users = {}                              \* trigger passes
          /\ users' = users \union {a}
          /\ pc' = [pc EXCEPT ![a] = "link"]
          /\ UNCHANGED <<accounts, records, snap, res>>
       \/ /\ users # {}                              \* trigger ABORT -> closed
          /\ Finish(a, "registered") /\ UNCHANGED <<users, accounts, records, snap>>
       \/ /\ users = {}                              \* validation refuses (no write)
          /\ Finish(a, "refused") /\ UNCHANGED <<users, accounts, records, snap>>

\* sign-up.mjs:241  linkAccount, a SEPARATE statement from createUser
RLink(a) == /\ pc[a] = "link"
    /\ \/ /\ accounts' = accounts \union {a}
          /\ pc' = [pc EXCEPT ![a] = "list"]
          /\ UNCHANGED <<users, records, snap, res>>
       \/ /\ CrashPossible                           \* fault between the two statements
          /\ Finish(a, "crashed") /\ UNCHANGED <<users, accounts, records, snap>>

\* instance.ts:336-341  records.mounts.list() / backends.list()
RList(a) == /\ pc[a] = "list"
    /\ snap' = [snap EXCEPT ![a] = records]
    /\ pc' = [pc EXCEPT ![a] = "drop"]
    /\ UNCHANGED <<users, accounts, records, res>>

\* instance.ts:337-342  remove() for each listed row only
RDrop(a) == /\ pc[a] = "drop"
    /\ records' = records \ snap[a]
    /\ pc' = [pc EXCEPT ![a] = "create"]
    /\ UNCHANGED <<users, accounts, snap, res>>

\* instance.ts:356-372  backends.create then mounts.create (one row stands for both)
RCreate(a) == /\ pc[a] = "create"
    /\ records' = records \union {<<"reg", a>>}
    /\ Finish(a, "registered")
    /\ UNCHANGED <<users, accounts, snap>>

(* ---- import: importInstance, archive.ts ---- *)

\* archive.ts:319  users.count() > 0 -> RegistrationClosed
ICount(a) == /\ pc[a] = "start"
    /\ IF users # {}
         THEN Finish(a, "closed") /\ UNCHANGED <<users, accounts, records, snap>>
         ELSE /\ pc' = [pc EXCEPT ![a] = "token"] /\ UNCHANGED <<users, accounts, records, snap, res>>

\* archive.ts:322  requireSetupToken
IToken(a) == /\ pc[a] = "token"
    /\ IF TokenOk(a)
         THEN /\ pc' = [pc EXCEPT ![a] = "write"] /\ UNCHANGED <<users, accounts, records, snap, res>>
         ELSE Finish(a, "refused") /\ UNCHANGED <<users, accounts, records, snap>>

\* archive.ts:323-348 key/file/owner/plan checks: pure, may refuse (nothing written);
\* archive.ts:359  archive.write: ONE atomic batch. The `user` INSERT inside it is
\* guarded by the trigger, so if any user exists the whole batch rolls back.
IWrite(a) == /\ pc[a] = "write"
    /\ \/ /\ users = {}
          /\ users' = users \union {a} /\ accounts' = accounts \union {a}
          /\ records' = records \union {<<"imp", a>>}
          /\ Finish(a, "imported") /\ UNCHANGED snap
       \/ /\ users # {}                               \* batch aborted: nothing written
          /\ Finish(a, "closed") /\ UNCHANGED <<users, accounts, records, snap>>
       \/ /\ Finish(a, "invalid") /\ UNCHANGED <<users, accounts, records, snap>>

Next == \/ \E a \in Regs : RCount(a) \/ RToken(a) \/ RSignUp(a) \/ RLink(a)
                           \/ RList(a) \/ RDrop(a) \/ RCreate(a)
        \/ \E a \in Imps : ICount(a) \/ IToken(a) \/ IWrite(a)
        \/ (\A a \in Actors : pc[a] = "done") /\ UNCHANGED vars   \* allow termination

Spec == Init /\ [][Next]_vars

TypeOK ==
    /\ users \subseteq Actors /\ accounts \subseteq Actors
    /\ pc \in [Actors -> {"start","token","signup","link","list","drop","create","write","done"}]

(* ---------------------------- properties ---------------------------- *)

\* P1 (harm: two owners, or an owner who is not the one answered "registered").
OneOwner == Cardinality(users) <= 1

\* P2 closed for good: the owner slot never reopens or changes hands.
ClosedForever == [][users # {} => users' = users]_vars

\* P3 (harm: an unauthorised visitor becomes owner on a token-protected instance).
TokenGuard == users # {} => TokenOk(CHOOSE a \in users : TRUE)

\* P4 a success answer is given only to the real owner, and every owner was answered
\*    consistently: nobody is told "registered"/"imported" unless they are the owner.
HonestAnswer == \A a \in Actors :
    res[a] \in {"registered", "imported"} => users = {a}

\* P5 registration and import are exclusive: never records of both origins.
Exclusive == ~(\E x, y \in records : x[1] = "reg" /\ y[1] = "imp")

\* P6 no adoption: once the instance is settled, no record from before the owner remains.
NoAdoption == (\A a \in Actors : pc[a] = "done") /\ users # {} => Orphan \notin records

\* P7 the owner can sign in: an owner row always has a credential once all actors are idle.
OwnerCanSignIn == (\A a \in Actors : pc[a] \in {"start","done"}) /\ users # {} =>
    \A u \in users : u \in accounts

=============================================================================
