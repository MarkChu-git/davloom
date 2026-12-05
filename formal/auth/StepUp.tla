------------------------------- MODULE StepUp ---------------------------------
(***************************************************************************)
(* Machine 4: the life of a session and its "proof of presence".           *)
(*                                                                         *)
(*   Session row: session.created_at + session.verified_at                 *)
(*     (packages/database/src/schema.ts:34; Better Auth additionalFields,  *)
(*      packages/auth/src/auth.ts:185-190)                                 *)
(*   verifiedAt of a session = max(createdAt, verified_at)                 *)
(*     packages/auth/src/identity.ts:104-118 (sessionUser)                  *)
(*   fresh  <=>  verifiedAt <= now < verifiedAt + 5 min                    *)
(*     packages/core/src/instance.ts:386-392 (isFresh, STEP_UP_WINDOW_MS)  *)
(*   Step-up gate, as TWO reads of the session:                            *)
(*     (1) onBeforeHandle -> refuseUnverified -> requireVerified           *)
(*         apps/api/src/app.ts:619-628 (Elysia hook), :509-520             *)
(*     (2) the handler runs `authed` -> requireUser (app.ts:388-397),      *)
(*         which only checks that a session exists, NOT freshness          *)
(*   Re-verification: reverify (identity.ts:123-153) sets verified_at      *)
(*     := now; only the owner's password (+ code) can make it succeed.     *)
(*   Password change: Dashboard sends revokeOtherSessions:false            *)
(*     (apps/web/src/features/api/account.ts:129-130; pinned by            *)
(*      SettingsPage.test.tsx:258), so Better Auth keeps every session.    *)
(*                                                                         *)
(* One tick = 1 minute; Window = 5 ticks is too large to explore, so       *)
(* Window = 2 ticks stands for the 5 minutes.                              *)
(*                                                                         *)
(* Sessions: 1 = the owner's browser, 2 = a session someone else holds     *)
(* (a stolen cookie) or the owner's other device. Freshness is per         *)
(* SESSION: session 2 never knows the password, so it never re-verifies    *)
(* and is never fresh after tick Window; it stays a live session.          *)
(*                                                                         *)
(* Abstracted away: two-step codes and passkeys (they only decide whether  *)
(* a re-verification succeeds), attempt locks (Attempts.tla), session      *)
(* expiry (Better Auth's 7-day expiresIn), the Dashboard's WebDAV         *)
(* requests (the same gate through davEffect), clock skew between          *)
(* isolates.                                                               *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Window,         \* STEP_UP_WINDOW_MS in ticks
    MaxT,           \* last tick
    RevokeOthers,   \* change-password sends revokeOtherSessions (the Dashboard: FALSE)
    ChecksFresh,    \* refuseUnverified really checks freshness (verification.ts / laws)
    RechecksSession, \* the handler re-reads the session (requireUser)
    ActRechecksFresh \* FIX (not in the code): the handler also re-judges freshness

Sess == {1, 2}

VARIABLES clock, live, born, verifiedAt, pwv, pc, chk, done

vars == <<clock, live, born, verifiedAt, pwv, pc, chk, done>>

\* live: set of session ids whose row exists
\* born[s]: password version when s was created;  verifiedAt[s]: max(created, verified_at)
\* pwv: current password version
\* pc: the one in-flight step-up action: "idle" | "checked"; chk: [s, at, v] of its check
\* done: log of executed step-up actions [s, checkedAt, v (verifiedAt seen), at (executed)]

Init ==
    /\ clock = 0
    /\ live = Sess                     \* both sessions were created at tick 0
    /\ born = [s \in Sess |-> 0]
    /\ verifiedAt = [s \in Sess |-> 0]
    /\ pwv = 0
    /\ pc = "idle"
    /\ chk = [s |-> 0, at |-> 0, v |-> 0]
    /\ done = {}

Fresh(v, now) == v <= now /\ now - v < Window

Tick == /\ clock < MaxT /\ clock' = clock + 1
        /\ UNCHANGED <<live, born, verifiedAt, pwv, pc, chk, done>>

\* identity.ts:148-150  reverify: password right (owner's session only) -> verified_at := now
Reverify == /\ 1 \in live
            /\ verifiedAt' = [verifiedAt EXCEPT ![1] = clock]
            /\ UNCHANGED <<clock, live, born, pwv, pc, chk, done>>

\* sign-out of a session (end-self, or revoke-session from another tab)
SignOut(s) == /\ s \in live /\ live' = live \ {s}
              /\ UNCHANGED <<clock, born, verifiedAt, pwv, pc, chk, done>>

\* app.ts:619-628  step 1: the Elysia hook reads the session and judges freshness
Check(s) == /\ pc = "idle" /\ s \in live /\ done = {}   \* one step-up action per run keeps the space small
            /\ (~ChecksFresh) \/ Fresh(verifiedAt[s], clock)
            /\ pc' = "checked" /\ chk' = [s |-> s, at |-> clock, v |-> verifiedAt[s]]
            /\ UNCHANGED <<clock, live, born, verifiedAt, pwv, done>>

\* app.ts:388-397  step 2: the handler (`authed`) re-reads the session, then acts.
\* The action is a password change (effect "credential"): password version +1; sessions
\* other than the caller's survive unless revokeOtherSessions is sent.
Act == /\ pc = "checked"
       /\ (~RechecksSession) \/ chk.s \in live
       /\ (~ActRechecksFresh) \/ Fresh(verifiedAt[chk.s], clock)
       /\ done' = done \union {[s |-> chk.s, checkedAt |-> chk.at, v |-> chk.v, at |-> clock,
                               alive |-> chk.s \in live, vNow |-> verifiedAt[chk.s]]}
       /\ pwv' = pwv + 1
       \* Better Auth change-password with revokeOtherSessions: every session ends and the
       \* caller gets a NEW one (born with the new password, verified now).
       /\ live' = IF RevokeOthers THEN {chk.s} ELSE live
       /\ born' = IF RevokeOthers THEN [born EXCEPT ![chk.s] = pwv + 1] ELSE born
       /\ verifiedAt' = IF RevokeOthers THEN [verifiedAt EXCEPT ![chk.s] = clock] ELSE verifiedAt
       /\ pc' = "idle"
       /\ UNCHANGED <<clock, chk>>

\* The handler refuses (401 / 403) and the request ends without effect.
Abort == /\ pc = "checked"
         /\ ~(((~RechecksSession) \/ chk.s \in live) /\ ((~ActRechecksFresh) \/ Fresh(verifiedAt[chk.s], clock)))
         /\ pc' = "idle" /\ UNCHANGED <<clock, live, born, verifiedAt, pwv, chk, done>>

Next == Abort \/ Tick \/ Reverify \/ (\E s \in Sess : SignOut(s) \/ Check(s)) \/ Act
        \/ (clock = MaxT /\ pc = "idle" /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

(* ---------------------------- properties ---------------------------- *)

\* S1. A step-up action ran only if its session proved presence within the window when the
\*     gate looked (the Bend law verification_permits / laws U.*; here, the gate in app.ts).
FreshAtCheck == \A a \in done : Fresh(a.v, a.checkedAt)

\* S2. A step-up action never runs for a session that no longer exists when it starts
\*     (the handler's requireUser re-read).
SessionAliveAtAct == \A a \in done : a.alive

\* S3. The action runs while the proof is still fresh at the moment it takes effect.
\*     NOT guaranteed: the check happens when the request arrives, the action after its
\*     body is read. See README (accepted: bounds request start, not completion).
FreshAtExecution == \A a \in done : Fresh(a.vNow, a.at)

\* S4. After a password change no session created before it still lives.
\*     NOT guaranteed with the Dashboard's revokeOtherSessions:false (README: design call).
NoStaleSessionAfterPasswordChange == \A s \in live : born[s] = pwv

=============================================================================
