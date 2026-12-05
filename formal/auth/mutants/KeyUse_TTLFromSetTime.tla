-------------------------------- MODULE KeyUse_TTLFromSetTime --------------------------------
(***************************************************************************)
(* Machine 3: the life of an API Key on WebDAV: valid -> (expired |        *)
(* revoked), against the per-isolate credential cache.                     *)
(*                                                                         *)
(*   credentialOf     apps/api/src/app.ts:403-440  (the cache: :239, :417-428) *)
(*       now := Date.now() at the START of the request (:409)              *)
(*       cache hit if until > now (:418) -> reuse, even a null (refused)   *)
(*       miss: await verifyApiKey(key, now) (:422) THEN cache.set(...      *)
(*             until: now + CREDENTIAL_TTL_MS) (:427)  -- two awaits apart *)
(*   verifyApiKey     packages/core/src/instance.ts:833-859                *)
(*       one SELECT by hash; refuses !enabled or expiresAt <= now         *)
(*   DELETE /api/keys/:id   app.ts:768-775: revokeKey (DELETE row), THEN   *)
(*       credentials.clear() -- only THIS isolate's map                    *)
(*   CREDENTIAL_TTL_MS = 30_000 (app.ts:239)                               *)
(*                                                                         *)
(* One tick = the unit of time; TTL ticks = 30 s. Isolates are separate    *)
(* processes with their own cache; only the DB is shared. A request is     *)
(* three steps: begin (capture `now`, look at the cache), read (SELECT),   *)
(* set (fill the cache, answer). The revoker is two steps: DELETE, clear.  *)
(*                                                                         *)
(* Abstracted away: the key's secret, access level, scope, lastUsedAt      *)
(* writes, the in-flight operation after the credential was accepted (an  *)
(* upload that started before the revoke keeps running: the bounds below   *)
(* are on when a request STARTS), the 1000-entry eviction.                 *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
    TTL,        \* CREDENTIAL_TTL_MS in ticks
    MaxT,       \* last tick explored
    ExpAt,      \* tick at which the key expires (expiresAt), or MaxT+10 for never
    SlidingTTL, \* mutation switch: a cache hit extends the entry (NOT the code)
    ChecksExpiry, \* verifyApiKey refuses expiresAt <= now (instance.ts:841-845)
    AllInIsolate1, \* mutation harness only: put request 3 in isolate 1 too
    FixGeneration \* FIX (not in the code): Set skips the cache if clear() ran since Begin

Reqs == {1, 2, 3}
Iso == [r \in Reqs |-> IF r = 3 /\ ~AllInIsolate1 THEN 2 ELSE 1]   \* requests 1,2 in isolate 1; 3 in isolate 2
NoEntry == [kind |-> "none", until |-> 0]

VARIABLES clock, db, revokedAt, rv, clearedFlag, cache, pc, start, cred, acc, afterClear, gen, genAt

vars == <<clock, db, revokedAt, rv, clearedFlag, cache, pc, start, cred, acc, afterClear, gen, genAt>>

Init ==
    /\ clock = 0 /\ db = "valid" /\ revokedAt = 0 /\ rv = "start" /\ clearedFlag = FALSE
    /\ cache = [i \in {1, 2} |-> NoEntry]
    /\ pc = [r \in Reqs |-> "new"]
    /\ start = [r \in Reqs |-> 0]
    /\ cred = [r \in Reqs |-> "none"]
    /\ acc = {}                 \* set of <<request, start tick>> accepted
    /\ afterClear = [r \in Reqs |-> FALSE]
    /\ gen = 0 /\ genAt = [r \in Reqs |-> 0]   \* number of clear() calls; what Begin saw

Tick == /\ clock < MaxT /\ clock' = clock + 1
        /\ UNCHANGED <<db, revokedAt, rv, clearedFlag, cache, pc, start, cred, acc, afterClear, gen, genAt>>

\* app.ts:409-420  now = Date.now(); look in the cache
Begin(r) == /\ pc[r] = "new"
    /\ start' = [start EXCEPT ![r] = clock]
    /\ afterClear' = [afterClear EXCEPT ![r] = (Iso[r] = 1 /\ rv = "done")]
    /\ genAt' = [genAt EXCEPT ![r] = gen]
    /\ UNCHANGED <<clock, db, revokedAt, rv, clearedFlag, gen>>
    /\ LET e == cache[Iso[r]]
       IN IF e.kind # "none" /\ e.until > clock
            THEN /\ pc' = [pc EXCEPT ![r] = "done"]
                 /\ acc' = (IF e.kind = "valid" THEN acc \union {<<r, clock>>} ELSE acc)
                 /\ cache' = (IF SlidingTTL /\ e.kind = "valid"
                               THEN [cache EXCEPT ![Iso[r]] = [kind |-> "valid", until |-> clock + TTL]]
                               ELSE cache)
                 /\ UNCHANGED cred
            ELSE /\ pc' = [pc EXCEPT ![r] = "read"] /\ UNCHANGED <<acc, cache, cred>>

\* instance.ts:833-859  one SELECT by hash, judged against `now` captured at the start
Read(r) == /\ pc[r] = "read"
    /\ cred' = [cred EXCEPT ![r] = (IF db = "valid" /\ ((~ChecksExpiry) \/ start[r] < ExpAt)
                                      THEN "valid" ELSE "null")]
    /\ pc' = [pc EXCEPT ![r] = "set"]
    /\ UNCHANGED <<clock, db, revokedAt, rv, clearedFlag, cache, start, acc, afterClear, gen, genAt>>

\* app.ts:422-428  credentials.set(key, {credential, until: now + TTL}); answer
Set(r) == /\ pc[r] = "set"
    /\ cache' = (IF FixGeneration /\ Iso[r] = 1 /\ genAt[r] # gen THEN cache
                 ELSE [cache EXCEPT ![Iso[r]] = [kind |-> cred[r], until |-> clock + TTL]])
    /\ acc' = (IF cred[r] = "valid" THEN acc \union {<<r, start[r]>>} ELSE acc)
    /\ pc' = [pc EXCEPT ![r] = "done"]
    /\ UNCHANGED <<clock, db, revokedAt, rv, clearedFlag, cred, start, afterClear, gen, genAt>>

\* app.ts:768-775 revokeKey: DELETE the row, then credentials.clear() in THIS isolate (1)
Revoke == /\ rv = "start" /\ db' = "revoked" /\ revokedAt' = clock /\ rv' = "clear"
          /\ UNCHANGED <<clock, clearedFlag, cache, pc, start, cred, acc, afterClear, gen, genAt>>
Clear == /\ rv = "clear" /\ cache' = [cache EXCEPT ![1] = NoEntry] /\ rv' = "done"
         /\ clearedFlag' = TRUE /\ gen' = gen + 1
         /\ UNCHANGED <<clock, db, revokedAt, pc, start, cred, acc, afterClear, genAt>>

Next == Tick \/ Revoke \/ Clear \/ (\E r \in Reqs : Begin(r) \/ Read(r) \/ Set(r))
        \/ (clock = MaxT /\ rv = "done" /\ (\A r \in Reqs : pc[r] = "done") /\ UNCHANGED vars)  \* end of run
Spec == Init /\ [][Next]_vars

(* ---------------------------- properties ---------------------------- *)

\* K1. Revocation lag is at most the cache TTL: a request that STARTS later than TTL after the
\*     key was revoked is never accepted, in any isolate.
RevokeBound == db = "revoked" => \A p \in acc : p[2] < revokedAt + TTL

\* K2. An expired key is accepted by no request that starts more than TTL after expiry.
ExpiryBound == \A p \in acc : p[2] < ExpAt + TTL

\* K3. In the isolate that handled the revoke, no request that starts after the revoke finished
\*     (DELETE and clear) is accepted. NOT guaranteed: see README (accepted, within TTL).
LocalRevokeImmediate == \A p \in acc : ~(Iso[p[1]] = 1 /\ afterClear[p[1]])

=============================================================================
