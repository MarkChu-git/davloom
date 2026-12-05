--------------------------- MODULE AuthRedirect_NoNavigate ---------------------------
(***************************************************************************)
(* Session expiry -> redirect to sign-in -> sign in again -> back to the   *)
(* Dashboard, through TanStack Query's `me` and `session` caches.          *)
(*                                                                         *)
(* Code modeled                                                            *)
(*   routes/_app/_dashboard.tsx:54-92   DashboardLayout: if me.isError and  *)
(*       the error is a 401 -> <GoTo href=sign-in?redirect=.../>            *)
(*   auth/GoTo.tsx:11-18                navigate once per address            *)
(*   api/queries.ts:83-112 (createQueryClient)  QueryCache.onError on a    *)
(*       401: setQueryData(session, null) + invalidate `me`                 *)
(*   api/queries.ts:125-130 (meQuery), :137-141 (sessionQuery), staleTime   *)
(*   auth/SignInPage.tsx:130-206   session.data != null -> GoTo target;    *)
(*       signedIn(): invalidateQueries(me); navigate(target)                *)
(*   auth/useSignOut.tsx:18-27     client.clear(); navigate(/sign-in)        *)
(*   TanStack Query v5.108.4 (node_modules/.bun/@tanstack+query-core@..):  *)
(*       query.js fetchState(): `status: "pending"` is set on a fetch only  *)
(*       when the query has NO data; queryObserver.js createResult(): the   *)
(*       first render of a new observer already shows that fetch state.     *)
(*       So a query that failed WITH data keeps status "error" (and the     *)
(*       old error) while it refetches on mount.                            *)
(*                                                                         *)
(* The bounce below needs the person to sign in within 5 minutes of the    *)
(* redirect (queries are garbage-collected after gcTime = 5 min; `MeGC`).    *)
(* Abstracted away: time (staleTime is the `SessStale` event), retries,    *)
(* non-401 errors, the redirect address (`returnTo`), React render order.   *)
(*                                                                         *)
(* FIX_RESET: FALSE = code as is. TRUE = signedIn() resets the `me` query  *)
(* (resetQueries / removeQueries) instead of only invalidating it.          *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS FIX_RESET, MAX_EXPIRIES

VARIABLES
  srv,          \* server-side session: "valid" | "expired"
  expiries,     \* how many times it expired (bound)
  route,        \* "dash" (DashboardLayout mounted) | "signin" (SignInPage)
  meStatus,     \* me query: "pending" | "success" | "error"(401)
  meData,       \* me query holds data
  meFetching,   \* a fetch of `me` is in flight
  meStale,      \* me is invalidated/stale (refetch on next mount)
  sess,         \* session query cache: "unknown" | "user" | "null"
  sessFresh,    \* within staleTime (10 s) of the last write
  sessFetching, \* a fetch of `session` is in flight
  justSignedIn  \* the person submitted the sign-in form and has not yet seen the Dashboard

vars == <<srv, expiries, route, meStatus, meData, meFetching, meStale,
          sess, sessFresh, sessFetching, justSignedIn>>

TypeOK ==
  /\ srv \in {"valid", "expired"} /\ expiries \in 0..MAX_EXPIRIES
  /\ route \in {"dash", "signin"}
  /\ meStatus \in {"pending", "success", "error"}
  /\ {meData, meFetching, meStale, sessFresh, sessFetching, justSignedIn} \subseteq BOOLEAN
  /\ sess \in {"unknown", "user", "null"}

Init ==
  /\ srv = "valid" /\ expiries = 0 /\ route = "dash"
  /\ meStatus = "success" /\ meData = TRUE /\ meFetching = FALSE /\ meStale = FALSE
  /\ sess = "unknown" /\ sessFresh = FALSE /\ sessFetching = FALSE
  /\ justSignedIn = FALSE

\* The server session ends (expiry, revoked in another tab, signed out there).
Expire ==
  /\ srv = "valid" /\ expiries < MAX_EXPIRIES
  /\ srv' = "expired" /\ expiries' = expiries + 1
  /\ UNCHANGED <<route, meStatus, meData, meFetching, meStale, sess, sessFresh,
                 sessFetching, justSignedIn>>

\* A query of the page (a listing, the keys...) is refused with 401:
\* QueryCache.onError writes session = null and invalidates `me`, which has an
\* active observer while DashboardLayout is mounted (queries.ts:83-112).
Other401 ==
  /\ route = "dash" /\ srv = "expired" /\ ~meFetching
  /\ sess' = "null" /\ sessFresh' = TRUE
  /\ meStale' = TRUE /\ meFetching' = TRUE
  /\ UNCHANGED <<srv, expiries, route, meStatus, meData, sessFetching, justSignedIn>>

\* The `me` request answers. Its own 401 also runs QueryCache.onError.
MeDone ==
  /\ meFetching
  /\ meFetching' = FALSE
  /\ IF srv = "valid"
       THEN /\ meStatus' = "success" /\ meData' = TRUE /\ meStale' = FALSE
            /\ justSignedIn' = FALSE
            /\ UNCHANGED <<sess, sessFresh>>
       ELSE /\ meStatus' = "error"          \* data (if any) is kept
            /\ UNCHANGED <<meData, meStale, justSignedIn>>
            /\ sess' = "null" /\ sessFresh' = TRUE
  /\ UNCHANGED <<srv, expiries, route, sessFetching>>

\* DashboardLayout's first branch: me.isError and the error is a 401 -> <GoTo>,
\* whose effect navigates to the sign-in page (_dashboard.tsx:63-65). The sign-in
\* page mounts and its `session` query refetches when it is stale (useQuery mount).
GoToSignIn ==
  /\ route = "dash" /\ meStatus = "error"
  /\ route' = "signin"
  /\ sessFetching' = IF sessFresh THEN sessFetching ELSE TRUE
  /\ UNCHANGED <<srv, expiries, meStatus, meData, meFetching, meStale, sess,
                 sessFresh, justSignedIn>>

SessDone ==
  /\ sessFetching
  /\ sessFetching' = FALSE /\ sessFresh' = TRUE
  /\ sess' = IF srv = "valid" THEN "user" ELSE "null"
  /\ UNCHANGED <<srv, expiries, route, meStatus, meData, meFetching, meStale, justSignedIn>>

\* staleTime (10 s) passes.
SessStale ==
  /\ sessFresh /\ sessFresh' = FALSE
  /\ UNCHANGED <<srv, expiries, route, meStatus, meData, meFetching, meStale, sess,
                 sessFetching, justSignedIn>>

\* DashboardLayout mounts (navigate to a Dashboard address). useQuery's first
\* render already carries the fetch the mount starts (createResult, fetchOnMount):
\* with data -> status unchanged; without data -> "pending".
EnterDash(newSrv, newJust, resetMe) ==
  LET d == IF resetMe THEN FALSE ELSE meData
      st == IF resetMe THEN "pending" ELSE meStatus
      stale == resetMe \/ meStale
      fetchNow == meFetching \/ stale \/ ~d
  IN /\ route' = "dash"
     /\ meFetching' = fetchNow
     /\ meData' = d
     /\ meStatus' = IF fetchNow /\ ~d THEN "pending" ELSE st
     /\ meStale' = IF fetchNow THEN stale ELSE FALSE
     /\ srv' = newSrv /\ justSignedIn' = newJust

\* SignInPage: session.data != null -> <GoTo href={target}/> (SignInPage.tsx:146).
SignInGoesOn ==
  /\ route = "signin" /\ sess = "user"
  /\ EnterDash(srv, justSignedIn, FALSE)
  /\ UNCHANGED <<expiries, sess, sessFresh, sessFetching>>

\* The person submits the form (password / second step / passkey): the server
\* opens a session; signedIn() invalidates `me` (no observer is mounted, so
\* nothing refetches) and navigates (SignInPage.tsx:156-159).
SubmitSignIn ==
  /\ route = "signin" /\ sess # "user"
  /\ srv' = "valid" /\ justSignedIn' = TRUE
  /\ UNCHANGED <<route, meStatus, meData, meFetching, meStale>>
  /\ UNCHANGED <<expiries, sess, sessFresh, sessFetching>>

\* Explicit sign out (useSignOut.tsx:18-27): the server ends the session,
\* client.clear() empties every cache, then navigate("/sign-in"). The still
\* mounted DashboardLayout re-reads `me` at once.
SignOutClear ==
  /\ route = "dash" /\ srv = "valid" /\ expiries < MAX_EXPIRIES
  /\ srv' = "expired" /\ expiries' = expiries + 1
  /\ meStatus' = "pending" /\ meData' = FALSE /\ meFetching' = TRUE /\ meStale' = FALSE
  /\ sess' = "unknown" /\ sessFresh' = FALSE /\ sessFetching' = FALSE
  /\ UNCHANGED <<route, justSignedIn>>

SignOutNavigate ==
  /\ route = "dash" /\ srv = "expired" /\ sess = "unknown" /\ meData = FALSE
  /\ route' = "signin"
  /\ sessFetching' = TRUE
  /\ UNCHANGED <<srv, expiries, meStatus, meData, meFetching, meStale, sess, sessFresh,
                 justSignedIn>>

\* TanStack Query garbage-collects a query 5 minutes (gcTime) after its last
\* observer left: if the person takes longer than that to sign in again, `me`
\* starts from scratch (status pending, no data) and nothing bounces.
MeGC ==
  /\ route = "signin" /\ ~meFetching
  /\ meStatus' = "pending" /\ meData' = FALSE /\ meStale' = FALSE
  /\ UNCHANGED <<srv, expiries, route, meFetching, sess, sessFresh, sessFetching, justSignedIn>>

Next ==
  \/ MeGC
  \/ Expire \/ Other401 \/ MeDone \/ GoToSignIn \/ SessDone \/ SessStale
  \/ SignInGoesOn \/ SubmitSignIn \/ SignOutClear \/ SignOutNavigate

Fairness ==
  /\ WF_vars(MeDone) /\ WF_vars(SessDone) /\ WF_vars(GoToSignIn)
  /\ WF_vars(SignInGoesOn) /\ WF_vars(SubmitSignIn) /\ WF_vars(Other401)
  /\ WF_vars(SignOutNavigate)

Spec == Init /\ [][Next]_vars /\ Fairness

(* ------------------------------ Properties ----------------------------- *)

\* Right after the person signed in again (and the server session is valid) the
\* Dashboard must not send them back to the sign-in page.
NoBounceAfterSignIn ==
  ~(route = "dash" /\ justSignedIn /\ srv = "valid" /\ meStatus = "error")

\* ... and they must not be left looking at the sign-in form with a valid session.
NoFormAfterSignIn ==
  ~(route = "signin" /\ justSignedIn /\ srv = "valid" /\ sess # "user" /\ ~sessFetching)

\* Whatever happens, a sign-in that went through ends on a working Dashboard.
SignedInReachesDashboard ==
  justSignedIn ~> (route = "dash" /\ meStatus = "success")

\* The Dashboard shell is never shown on top of a dead session for good: while
\* the server session is expired the person eventually reaches the sign-in page.
ExpiredReachesSignIn ==
  (srv = "expired" /\ route = "dash") ~> (route = "signin" \/ srv = "valid")
=============================================================================
