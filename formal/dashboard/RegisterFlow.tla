----------------------------- MODULE RegisterFlow -----------------------------
(***************************************************************************)
(* First visit: register -> sign in -> Dashboard, with a double submit.    *)
(*                                                                         *)
(* Code modeled (apps/web/src/features/auth/RegisterPage.tsx)               *)
(*   :192-194  `if (registration.data?.open === false) return <GoTo        *)
(*             href="/sign-in"/>`  (rendered by the page itself)            *)
(*   :208-243  submit(): register() -> signInWithPassword() ->              *)
(*             await invalidateQueries(registration) -> await invalidate    *)
(*             (me) -> await navigate("/") (:229); catch: registration_     *)
(*             closed (:236) -> invalidateQueries(registration).            *)
(*             submit() has NO `isSaving` guard (compare CredentialsPage    *)
(*             :242; SignInPage.tsx:174 has none either): the Enter key     *)
(*             (onEnter, :251, :313, :320) calls it again while one is in   *)
(*             flight; only the Register button is `isLoading` (:326).      *)
(*   auth/GoTo.tsx:11-18  navigate({href, replace}) in an effect            *)
(*   auth/SignInPage.tsx:146  session.data != null -> <GoTo target/>       *)
(*   routes/_app/_dashboard.tsx:63-65  me 401 -> <GoTo sign-in/>           *)
(*                                                                         *)
(* Abstracted away: field validation, the setup token, import mode, the     *)
(* second sign-in step, the redirect address. The order between a React     *)
(* re-render (GoTo's effect) and the async continuation of submit() is not  *)
(* fixed by the code, so every interleaving is allowed, including a stale   *)
(* GoTo effect that fires after the page was already left.                  *)
(*                                                                         *)
(* GUARD: TRUE = submit() ignores a call while one is in flight (the fix).  *)
(***************************************************************************)
EXTENDS Naturals

CONSTANT GUARD

VARIABLES
  owner,      \* server: the owner account exists
  sessOK,     \* server: this browser holds a valid session cookie
  regOpen,    \* client: registration query says "open"
  regPending, \* client: a refetch of the registration query is in flight
  gotoPending,\* RegisterPage rendered <GoTo sign-in/> and its effect has not run yet
  route,      \* "register" | "signin" | "dash"
  sess,       \* sign-in page's session read: "unknown" | "user" | "null"
  sub,        \* submit instance -> state
  saving      \* the page's isSaving state

vars == <<owner, sessOK, regOpen, regPending, gotoPending, route, sess, sub, saving>>

Subs == 1..2
SubStates == {"idle", "registering", "signingIn", "inval", "awaitReg", "navigating", "closedErr", "done", "failed"}

TypeOK == /\ route \in {"register", "signin", "dash"} /\ sub \in [Subs -> SubStates]
          /\ sess \in {"unknown", "user", "null"}

Init == /\ owner = FALSE /\ sessOK = FALSE /\ regOpen = TRUE /\ regPending = FALSE
        /\ gotoPending = FALSE /\ route = "register" /\ sess = "unknown"
        /\ sub = [s \in Subs |-> "idle"] /\ saving = FALSE

\* The person presses Enter / clicks Register.
Submit(s) ==
  /\ route = "register" /\ regOpen /\ sub[s] = "idle"
  /\ (GUARD => ~saving)
  /\ sub' = [sub EXCEPT ![s] = "registering"] /\ saving' = TRUE
  /\ UNCHANGED <<owner, sessOK, regOpen, regPending, gotoPending, route, sess>>

SrvRegister(s) ==
  /\ sub[s] = "registering"
  /\ IF owner THEN sub' = [sub EXCEPT ![s] = "closedErr"] /\ UNCHANGED owner
              ELSE sub' = [sub EXCEPT ![s] = "signingIn"] /\ owner' = TRUE
  /\ UNCHANGED <<sessOK, regOpen, regPending, gotoPending, route, sess, saving>>

SrvSignIn(s) ==
  /\ sub[s] = "signingIn"
  /\ sessOK' = TRUE /\ sub' = [sub EXCEPT ![s] = "inval"]
  /\ UNCHANGED <<owner, regOpen, regPending, gotoPending, route, sess, saving>>

\* await client.invalidateQueries(registration): the active query refetches.
InvalidateReg(s) ==
  /\ sub[s] \in {"inval", "closedErr"}
  /\ regPending' = TRUE
  /\ sub' = [sub EXCEPT ![s] = IF sub[s] = "inval" THEN "awaitReg" ELSE "failed"]
  /\ saving' = IF sub[s] = "closedErr" THEN FALSE ELSE saving
  /\ UNCHANGED <<owner, sessOK, regOpen, gotoPending, route, sess>>

\* The registration answer arrives; the page re-renders: open === false -> <GoTo/>.
RegFetched ==
  /\ regPending
  /\ regPending' = FALSE /\ regOpen' = ~owner
  /\ gotoPending' = (gotoPending \/ (route = "register" /\ owner))
  /\ UNCHANGED <<owner, sessOK, route, sess, sub, saving>>

AwaitReg(s) ==
  /\ sub[s] = "awaitReg" /\ ~regPending
  /\ sub' = [sub EXCEPT ![s] = "navigating"]
  /\ UNCHANGED <<owner, sessOK, regOpen, regPending, gotoPending, route, sess, saving>>

\* navigate({to: "/"}).
NavDash(s) ==
  /\ sub[s] = "navigating"
  /\ route' = "dash" /\ sub' = [sub EXCEPT ![s] = "done"]
  /\ UNCHANGED <<owner, sessOK, regOpen, regPending, gotoPending, sess, saving>>

\* GoTo's effect: navigate("/sign-in", {replace}). It may run late (stale).
GoToFire ==
  /\ gotoPending
  /\ gotoPending' = FALSE /\ route' = "signin" /\ sess' = "unknown"
  /\ UNCHANGED <<owner, sessOK, regOpen, regPending, sub, saving>>

\* SignInPage: its session query reads Better Auth's session.
SignInRead ==
  /\ route = "signin" /\ sess = "unknown"
  /\ sess' = IF sessOK THEN "user" ELSE "null"
  /\ UNCHANGED <<owner, sessOK, regOpen, regPending, gotoPending, route, sub, saving>>

SignInGoesOn ==
  /\ route = "signin" /\ sess = "user"
  /\ route' = "dash"
  /\ UNCHANGED <<owner, sessOK, regOpen, regPending, gotoPending, sess, sub, saving>>

\* The person types the credentials on the sign-in form (no session yet).
SignInSubmit ==
  /\ route = "signin" /\ sess = "null" /\ owner
  /\ sessOK' = TRUE /\ route' = "dash"
  /\ UNCHANGED <<owner, regOpen, regPending, gotoPending, sess, sub, saving>>

\* The Dashboard needs a session: /api/me 401 -> <GoTo sign-in/>.
DashNoSession ==
  /\ route = "dash" /\ ~sessOK
  /\ route' = "signin" /\ sess' = "unknown"
  /\ UNCHANGED <<owner, sessOK, regOpen, regPending, gotoPending, sub, saving>>

Next ==
  \/ \E s \in Subs : Submit(s) \/ SrvRegister(s) \/ SrvSignIn(s) \/ InvalidateReg(s)
                     \/ AwaitReg(s) \/ NavDash(s)
  \/ RegFetched \/ GoToFire \/ SignInRead \/ SignInGoesOn \/ SignInSubmit \/ DashNoSession

Fairness == /\ \A s \in Subs : WF_vars(SrvRegister(s)) /\ WF_vars(SrvSignIn(s))
                               /\ WF_vars(InvalidateReg(s)) /\ WF_vars(AwaitReg(s)) /\ WF_vars(NavDash(s))
            /\ WF_vars(RegFetched) /\ WF_vars(GoToFire) /\ WF_vars(SignInRead)
            /\ WF_vars(SignInGoesOn) /\ WF_vars(SignInSubmit) /\ WF_vars(DashNoSession)

Spec == Init /\ [][Next]_vars /\ Fairness

(* ------------------------------ Properties ----------------------------- *)

\* At most one owner is created, whatever the number of submits (server rule, sanity).
\* Whatever the interleaving, a registration that went through ends on the Dashboard with a session.
EndsOnDashboard == (owner /\ sessOK) ~> (route = "dash")

\* A person who submitted never ends up on the register page with the form disabled for good.
NotStuckSaving == saving ~> ~saving \/ route # "register"

\* The register page is left once the owner exists.
LeavesRegister == owner ~> (route # "register")
=============================================================================
