\* MUTANT UC_version_at_end: the version is read when the listing ends, not before it starts
\* base: ../UsageCache.tla; expected: TLC reports CacheStaleBound violated
---- MODULE UC_version_at_end ------------------------------
(***************************************************************************)
(* The usage cache that wraps an R2 or S3 backend: how long a listing's    *)
(* count of files and bytes may be shown after Davloom changed the tree.   *)
(*                                                                         *)
(* Code modelled: packages/storage/src/usage-cache.ts                      *)
(*   - changing(): runs a write/mkcol/remove/copy/move and bumps          *)
(*       entry.version in `finally`                            (l. 62-68)  *)
(*   - usage(): serve `measured` while now - at < limit, where limit is   *)
(*       maxAge if measured.version == entry.version, else                *)
(*       maxAgeAfterChange; else join `entry.pending`; else list         *)
(*       (version and `at` are read BEFORE the listing)        (l. 69-92)  *)
(*   - USAGE_MAX_AGE_MS = 5 min, USAGE_MAX_AGE_AFTER_CHANGE_MS = 1 min     *)
(*                                                                         *)
(* Time is a tick counter.  The "truth" is the number of changes whose     *)
(* effect on the bucket has happened; a listing reads the truth at one      *)
(* instant between its start and its end.  Two callers.                    *)
(* Abstracted: bytes vs files, several backends, the isolate map and key   *)
(* (a changed configuration lists again), release().                       *)
(*                                                                         *)
(* Constants: MaxAge, MaxAfter (ticks); UseVersion = the code's version     *)
(* test (mutant: FALSE, always MaxAge); MaxT bounds the clock.             *)
(***************************************************************************)
EXTENDS Integers

CONSTANTS MaxAge, MaxAfter, UseVersion, MaxT, MaxChanges

NONE == -1                \* no tick / no value yet
NOREC == [ok |-> FALSE, at |-> 0, ver |-> 0, val |-> 0, kind |-> "none", time |-> 0, endedNow |-> 0,
          lastEnd |-> -1, cs |-> 0, ce |-> 0, leAtCall |-> -1]

VARIABLES
  now,
  truth,                 \* changes whose effect is in the bucket
  version,               \* entry.version: changes whose call has returned
  lastEnd,               \* tick at which the newest change returned (NONE before any)
  chg,                   \* the change in flight: "none" | "effected"
  measured,              \* NONE or [at, ver, val]
  pending,               \* NONE or [at, ver, val (NONE until the listing has read the bucket)]
  call,                  \* per caller: "idle" | "joined" | "listing"
  callStart, callEnded,  \* tick the call began; changes returned before it began
  ans                    \* the last answer: [kind, at, val, time, endedNow, lastEnd] or NONE

Callers == {1, 2}

vars == <<now, truth, version, lastEnd, chg, measured, pending, call, callStart, callEnded, ans>>

Init ==
  /\ now = 0 /\ truth = 0 /\ version = 0 /\ lastEnd = NONE /\ chg = "none"
  /\ measured = NOREC /\ pending = NOREC
  /\ call = [c \in Callers |-> "idle"] /\ callStart = [c \in Callers |-> 0] /\ callEnded = [c \in Callers |-> 0]
  /\ ans = NOREC

Tick == /\ now < MaxT /\ now' = now + 1
        /\ UNCHANGED <<truth, version, lastEnd, chg, measured, pending, call, callStart, callEnded, ans>>

(* changing(): the call takes effect on the bucket, then returns, then version++ *)
ChangeEffect == /\ chg = "none" /\ truth < MaxChanges /\ chg' = "effected" /\ truth' = truth + 1
                /\ UNCHANGED <<now, version, lastEnd, measured, pending, call, callStart, callEnded, ans>>
ChangeEnd == /\ chg = "effected" /\ chg' = "none" /\ version' = version + 1 /\ lastEnd' = now
             /\ UNCHANGED <<now, truth, measured, pending, call, callStart, callEnded, ans>>

Limit(m) == IF UseVersion /\ m.ver # version THEN MaxAfter ELSE MaxAge

(* usage() *)
CallUsage(c) ==
  /\ call[c] = "idle"
  /\ callStart' = [callStart EXCEPT ![c] = now] /\ callEnded' = [callEnded EXCEPT ![c] = version]
  /\ IF measured.ok /\ now - measured.at < Limit(measured)
     THEN \* answered from the cache at once
          /\ ans' = [ok |-> TRUE, kind |-> "cache", at |-> measured.at, ver |-> 0, val |-> measured.val, time |-> now,
                     endedNow |-> version, lastEnd |-> lastEnd, cs |-> now, ce |-> version,
                     leAtCall |-> lastEnd]
          /\ UNCHANGED <<call, pending>>
     ELSE IF pending.ok
          THEN /\ call' = [call EXCEPT ![c] = "joined"] /\ UNCHANGED <<pending, ans>>
          ELSE /\ pending' = [NOREC EXCEPT !.ok = TRUE, !.at = now, !.ver = version, !.val = NONE]
               /\ call' = [call EXCEPT ![c] = "listing"] /\ UNCHANGED ans
  /\ UNCHANGED <<now, truth, version, lastEnd, chg, measured>>

\* The listing reads the bucket at one instant.
ListRead == /\ pending.ok /\ pending.val = NONE
            /\ pending' = [pending EXCEPT !.val = truth]
            /\ UNCHANGED <<now, truth, version, lastEnd, chg, measured, call, callStart, callEnded, ans>>

\* The listing ends: measured := {usage, at, version}; every waiting caller gets the answer.
ListEnd == /\ pending.ok /\ pending.val # NONE
           /\ measured' = [NOREC EXCEPT !.ok = TRUE, !.at = pending.at, !.ver = version, !.val = pending.val]
           /\ pending' = NOREC
           /\ \E c \in Callers : call[c] \in {"joined", "listing"}
           /\ call' = [c \in Callers |-> "idle"]
           /\ \E c \in Callers :
                /\ call[c] \in {"joined", "listing"}
                /\ ans' = [ok |-> TRUE, kind |-> call[c], at |-> pending.at, ver |-> 0, val |-> pending.val, time |-> now,
                           endedNow |-> version, lastEnd |-> lastEnd, cs |-> callStart[c],
                           ce |-> callEnded[c], leAtCall |-> lastEnd]
           /\ UNCHANGED <<now, truth, version, lastEnd, chg, callStart, callEnded>>

Next == Tick \/ ChangeEffect \/ ChangeEnd \/ ListRead \/ ListEnd \/ \E c \in Callers : CallUsage(c)

Spec == Init /\ [][Next]_vars

(* ----- properties ----- *)

\* The count shown never runs ahead of the bucket.
NeverAhead == ans.ok => ans.val <= truth

\* An answer from the cache that misses a change that has already returned is younger than
\* MaxAfter ticks, counted from the moment that change returned.
CacheStaleBound ==
  (ans.ok /\ ans.kind = "cache" /\ ans.val < ans.endedNow /\ ans.lastEnd # NONE)
    => ans.time - ans.lastEnd < MaxAfter

\* A caller that begins more than MaxAfter ticks after the last change returned gets a count
\* that includes every change that had returned by then, whatever it joined.
SeesOldChanges ==
  (ans.ok /\ ans.leAtCall # NONE /\ ans.cs - ans.leAtCall >= MaxAfter)
    => ans.val >= ans.ce
=============================================================================
