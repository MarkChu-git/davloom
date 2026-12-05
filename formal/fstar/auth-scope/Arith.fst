(*
  Models the time arithmetic of
    packages/auth/src/attempts.ts:33-48        `take` (one SQL upsert; the lockout of step-up and
                                                second-factor attempts)
    packages/webdav/src/handler.ts:899-905     lock expiry  expires = time + timeout * 1000
    packages/webdav/src/locks.ts:76,78 and apps/api/src/locks.ts / repositories.ts
                                                live iff expires > now (refresh needs the same)
    packages/core/src/instance.ts:389          `isFresh`, the step-up window
    packages/core/src/instance.ts:842          API key expiry, expired iff expiresAt <= now

  Numbers are mathematical integers: JavaScript numbers and SQLite INTEGERs are exact far beyond
  any millisecond timestamp (below 2^53 until the year 285,000), which `no_overflow` states for the
  lock arithmetic with the configured maximum.

  Proved for `take` (`row` is the stored count and last attempt time):
    locked_holds     while count >= MAX and now - last < LOCK, every attempt is refused and
                     leaves the row's last time unchanged: attempts during the lock neither pass
                     nor extend it, whatever the clock does (a clock behind `last` keeps the lock)
    lock_ends        the first attempt with now - last >= LOCK passes and restarts at count 1
    passes_bound     in a run of attempts that never reset, at most max(0, MAX - count) pass
    last_moves_below_max   `last` moves only while count < MAX or on a reset
  Proved for expiry: `lock_live_window`, `refresh_from_now`, `no_overflow`, `fresh_window`,
  `fresh_never_future`, `stale_stays_stale`.
  Not a bug but worth stating (`burst_per_lock`): an attacker gets MAX attempts, then waits LOCK
  after the MAX-th, so a sustained guesser gets MAX attempts per LOCK_MS, 480 a day.
*)
module Arith

open FStar.Mul

let max_attempts : int = 5
let lock_ms : int = 900000

type row = { count: int; last: int }

let expired (r: row) (now: int) : bool = now - r.last >= lock_ms

(* attempts.ts:33-48: the upsert on an existing row *)
let take_row (r: row) (now: int) : bool & row =
  let c' = if expired r now then 1 else r.count + 1 in
  let l' = if expired r now || r.count < max_attempts then now else r.last in
  (c' <= max_attempts, { count = c'; last = l' })

(* ... and for a first attempt: the insert *)
let take_none (now: int) : bool & row = (true, { count = 1; last = now })

let locked_holds (r: row) (now: int)
  : Lemma (requires r.count >= max_attempts /\ now - r.last < lock_ms)
          (ensures (let (p, r') = take_row r now in not p /\ r'.last = r.last /\ r'.count > max_attempts)) =
  ()

let lock_ends (r: row) (now: int)
  : Lemma (requires now - r.last >= lock_ms)
          (ensures (let (p, r') = take_row r now in p /\ r'.count = 1 /\ r'.last = now)) = ()

let last_moves_below_max (r: row) (now: int)
  : Lemma (ensures (let (_, r') = take_row r now in
                    r'.last = r.last \/ (r'.last = now /\ (expired r now \/ r.count < max_attempts)))) = ()

(* the attempt that reaches MAX starts the lock at its own time *)
let reaching_max_starts_lock (r: row) (now: int)
  : Lemma (requires r.count = max_attempts - 1 /\ not (expired r now))
          (ensures (let (p, r') = take_row r now in p /\ r'.count = max_attempts /\ r'.last = now)) = ()

(* A run of attempts at the given times. *)
let rec run (r: row) (ts: list int) : Tot (nat & row) (decreases ts) =
  match ts with
  | [] -> (0, r)
  | t :: rest ->
    let (p, r1) = take_row r t in
    let (q, r2) = run r1 rest in
    ((if p then 1 else 0) + q, r2)

(* the run never meets an expired row, so nothing resets *)
let rec no_reset (r: row) (ts: list int) : Tot bool (decreases ts) =
  match ts with
  | [] -> true
  | t :: rest -> not (expired r t) && no_reset (snd (take_row r t)) rest

let rec passes_bound (r: row) (ts: list int)
  : Lemma (requires no_reset r ts /\ r.count >= 0)
          (ensures fst (run r ts) <= (if r.count < max_attempts then max_attempts - r.count else 0) /\
                   (snd (run r ts)).count = r.count + FStar.List.Tot.length ts)
          (decreases ts) =
  match ts with
  | [] -> ()
  | t :: rest -> passes_bound (snd (take_row r t)) rest

(* a run on a locked row neither passes nor moves `last` *)
let rec locked_run (r: row) (ts: list int)
  : Lemma (requires r.count >= max_attempts /\ no_reset r ts)
          (ensures fst (run r ts) = 0 /\ (snd (run r ts)).last = r.last) (decreases ts) =
  match ts with
  | [] -> ()
  | t :: rest -> locked_run (snd (take_row r t)) rest

(* An attacker's best schedule: MAX attempts at once, then the first one after the lock. *)
let burst_per_lock (t0: int) : Lemma (ensures
    (let (p1, r1) = take_none t0 in
     let (p2, r2) = take_row r1 t0 in
     let (p3, r3) = take_row r2 t0 in
     let (p4, r4) = take_row r3 t0 in
     let (p5, r5) = take_row r4 t0 in
     let (p6, r6) = take_row r5 (t0 + lock_ms - 1) in
     let (p7, r7) = take_row r6 (t0 + lock_ms) in
     p1 /\ p2 /\ p3 /\ p4 /\ p5 /\ not p6 /\ p7 /\ r7.count = 1)) = ()

(* --- lock expiry ---------------------------------------------------------------------------- *)

let lock_expires (time timeout: int) : int = time + timeout * 1000
let live (expires now: int) : bool = expires > now

let lock_live_window (time timeout now: int)
  : Lemma (requires timeout >= 1)
          (ensures live (lock_expires time timeout) now <==> now < time + timeout * 1000) = ()

(* refresh restarts the clock from the refresh time, not from the old expiry *)
let refresh_from_now (time old_timeout time' timeout': int)
  : Lemma (requires time' >= time /\ timeout' >= 1)
          (ensures lock_expires time' timeout' = time' + timeout' * 1000) = ()

(* with the configured maximum of 3600 s and a clock before the year 3000, no loss of precision *)
let no_overflow (time timeout: int)
  : Lemma (requires 0 <= time /\ time < 32503680000000 /\ 1 <= timeout /\ timeout <= 3600)
          (ensures lock_expires time timeout < 9007199254740992) = ()

(* --- step-up and key expiry ----------------------------------------------------------------- *)

let step_up_window : int = 300000

(* instance.ts:389 *)
let is_fresh (verified_at now: int) : bool =
  verified_at <= now && now - verified_at < step_up_window

let fresh_window (v now: int)
  : Lemma (is_fresh v now <==> (v <= now /\ now < v + step_up_window)) = ()

let fresh_never_future (v now: int) : Lemma (requires v > now) (ensures not (is_fresh v now)) = ()

let stale_stays_stale (v now later: int)
  : Lemma (requires not (is_fresh v now) /\ later >= now /\ v <= now) (ensures not (is_fresh v later)) = ()

(* instance.ts:842: a key whose expiresAt is `e` works strictly before `e` *)
let key_works (e now: int) : bool = not (e <= now)
let key_window (e now: int) : Lemma (key_works e now <==> now < e) = ()
