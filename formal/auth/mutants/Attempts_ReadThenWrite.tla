------------------------------- MODULE Attempts_ReadThenWrite -------------------------------
(***************************************************************************)
(* Machine 5: the lock on proofs of presence (five wrong attempts, 15 min).*)
(*                                                                         *)
(*   createAttempts.take / .clear  packages/auth/src/attempts.ts:31-53     *)
(*       ONE statement: INSERT ... ON CONFLICT DO UPDATE SET               *)
(*         count = CASE WHEN expired THEN 1 ELSE count + 1 END             *)
(*         last  = CASE WHEN expired OR count < MAX THEN now ELSE last END *)
(*       RETURNING count; the attempt passes iff count <= MAX.             *)
(*   callers: Identity.reverify (identity.ts:131 take, :148 clear) and the *)
(*       Better Auth hooks for /two-factor/verify-* with a session         *)
(*       (auth.ts:200 take, :209 clear)                                    *)
(*                                                                         *)
(* Time is in ticks; LOCK ticks stand for LOCK_MS = 15 minutes, MAX for    *)
(* MAX_ATTEMPTS = 5. Two attacker threads send wrong proofs concurrently;  *)
(* the owner may succeed once (clear). `Atomic = FALSE` replaces the       *)
(* single statement with read-then-write, as a naive implementation would. *)
(*                                                                         *)
(* Abstracted away: which route the attempt came through (all share the    *)
(* same row per user), the proof itself (an attacker attempt always fails; *)
(* a pass here means "the attempt was allowed to be checked"), D1 vs       *)
(* Bun SQLite.                                                             *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MAX, LOCK, MaxT, MaxAttempts, Atomic, ExtendOnLockedAttempts

NoRow == [count |-> 0, last |-> 0, present |-> FALSE]

VARIABLES clock, row, passes, sent, pc, snap, lockStart, owner

vars == <<clock, row, passes, sent, pc, snap, lockStart, owner>>

Threads == {"A", "B"}

Init ==
    /\ clock = 0 /\ row = NoRow
    /\ passes = [t \in 0..MaxT |-> 0]  \* attempts allowed through, per tick, since the last clear
    /\ sent = 0
    /\ pc = [x \in Threads |-> "idle"]
    /\ snap = [x \in Threads |-> NoRow]
    /\ lockStart = 0                   \* tick of the attempt that reached MAX (when it did)
    /\ owner = "waiting"

\* The SQL of take(): the new row given the old one at time `now`.
Expired(r, now) == r.present /\ now - r.last >= LOCK
Next1(r, now) ==
    IF ~r.present \/ Expired(r, now)
      THEN [count |-> 1, last |-> now, present |-> TRUE]
      ELSE [count |-> r.count + 1,
            last |-> IF r.count < MAX \/ ExtendOnLockedAttempts THEN now ELSE r.last,
            present |-> TRUE]

Tick == /\ clock < MaxT /\ clock' = clock + 1
        /\ UNCHANGED <<row, passes, sent, pc, snap, lockStart, owner>>

Record(new) == /\ passes' = IF new.count <= MAX
                              THEN [passes EXCEPT ![clock] = @ + 1] ELSE passes
               /\ lockStart' = IF new.count = MAX /\ new.last = clock THEN clock ELSE lockStart

\* Atomic take: one statement.
TakeAtomic(x) == /\ Atomic /\ pc[x] = "idle" /\ sent < MaxAttempts
    /\ row' = Next1(row, clock) /\ sent' = sent + 1
    /\ Record(Next1(row, clock))
    /\ UNCHANGED <<clock, pc, snap, owner>>

\* Non-atomic take: SELECT, then a separate write from the stale snapshot.
TakeRead(x) == /\ ~Atomic /\ pc[x] = "idle" /\ sent < MaxAttempts
    /\ snap' = [snap EXCEPT ![x] = row] /\ pc' = [pc EXCEPT ![x] = "write"] /\ sent' = sent + 1
    /\ UNCHANGED <<clock, row, passes, lockStart, owner>>
TakeWrite(x) == /\ ~Atomic /\ pc[x] = "write"
    /\ row' = Next1(snap[x], clock)
    /\ Record(Next1(snap[x], clock))
    /\ pc' = [pc EXCEPT ![x] = "idle"]
    /\ UNCHANGED <<clock, sent, snap, owner>>

\* clear(): the owner proved presence; DELETE the row. The window log restarts.
Clear == /\ owner = "waiting" /\ owner' = "cleared"
         /\ row' = NoRow /\ passes' = [t \in 0..MaxT |-> 0] /\ lockStart' = 0
         /\ UNCHANGED <<clock, sent, pc, snap>>

Next == Tick \/ Clear \/ (\E x \in Threads : TakeAtomic(x) \/ TakeRead(x) \/ TakeWrite(x))
        \/ (clock = MaxT /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

(* ---------------------------- properties ---------------------------- *)

Sum(t) == LET S[i \in 0..LOCK] == IF i = 0 THEN 0
                                  ELSE S[i - 1] + (IF t + i - 1 <= MaxT THEN passes[t + i - 1] ELSE 0)
          IN S[LOCK]

\* L1. Between two successes, no window of LOCK ticks lets more than MAX attempts through.
AtMostMaxPerWindow == \A t \in 0..MaxT : Sum(t) <= MAX

\* L2. An attempt made during the lock neither passes nor moves the end of the lock:
\*     once the MAX-th attempt started the lock, `last` stays at that attempt's tick.
LockNotExtended == (row.present /\ row.count > MAX) => row.last = lockStart

\* L3. The lock lifts: LOCK ticks after the last counted attempt, the next one starts again at 1.
LockLifts == (row.present /\ clock - row.last >= LOCK) => Next1(row, clock).count = 1

=============================================================================
