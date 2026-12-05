------------------------------- MODULE KeyOnce -------------------------------
(***************************************************************************)
(* Credentials: an API key's secret is shown once, when the key is created. *)
(*                                                                         *)
(* Code modeled (apps/web/src/features/credentials/CredentialsPage.tsx)     *)
(*   :212-254  CreateKeyForm: useCreateKey() mutation of THIS component;    *)
(*             submit() -> `if (create.isPending) return;` then            *)
(*             create.mutate(vars, { onSuccess: ({key}) => onCreate(..) })  *)
(*   :328-335  Cancel (never disabled) and Create buttons                   *)
(*   :547-575  keyDialog = form | secret | undefined held in the page; the  *)
(*             form is rendered ONLY while step === "form" (:566), so      *)
(*             finish() (:367-375, run by Cancel / X / Escape) UNMOUNTS it *)
(*   :172-210  ShowOnce: the secret lives only in keyDialog state          *)
(*   api/queries.ts:185-192  useCreateKey: hook-level onSuccess invalidates *)
(*             the key list                                                 *)
(*   TanStack Query v5.108.4 mutationObserver.js:156-185: the callbacks    *)
(*             passed to mutate() run only `if (mutateOptions &&           *)
(*             this.hasListeners())`; an unmounted component has none.      *)
(*             Hook-level options (useMutation({onSuccess})) always run.    *)
(*                                                                         *)
(* Abstracted away: the key's fields, step-up on create, copy button,       *)
(* validation errors (they leave the form open and idle).                   *)
(*                                                                         *)
(* FIX_CANCEL: FALSE = as is. TRUE = Cancel is disabled while the create    *)
(* request is pending (or the secret is taken from mutateAsync / hook-level *)
(* onSuccess so it survives the unmount).                                   *)
(***************************************************************************)
EXTENDS Naturals

CONSTANT FIX_CANCEL

VARIABLES
  dlg,       \* keyDialog.step: "closed" | "form" | "secret"
  mut,       \* the form instance's mutation: "idle" | "pending"
  senderUp,  \* the form instance that sent the pending request is still mounted
  resp,      \* the create response: "none" | "inflight"
  created,   \* keys created by the current form instance
  shown,     \* times the secret was put on screen for it
  lost       \* a key was created whose secret was never shown

vars == <<dlg, mut, senderUp, resp, created, shown, lost>>

Init == /\ dlg = "closed" /\ mut = "idle" /\ senderUp = FALSE /\ resp = "none"
        /\ created = 0 /\ shown = 0 /\ lost = FALSE

OpenForm ==
  /\ dlg = "closed" /\ resp = "none"            \* one flow at a time keeps the bound small
  /\ dlg' = "form" /\ mut' = "idle" /\ senderUp' = FALSE
  /\ created' = 0 /\ shown' = 0
  /\ UNCHANGED <<resp, lost>>

\* submit(): `if (create.isPending) return;` then mutate(): the request leaves and
\* the server creates the key and its secret.
Submit ==
  /\ dlg = "form" /\ mut = "idle"
  /\ mut' = "pending" /\ senderUp' = TRUE /\ resp' = "inflight"
  /\ created' = created + 1
  /\ UNCHANGED <<dlg, shown, lost>>

\* Cancel button, header X or Escape: finish() -> setKeyDialog(undefined). The
\* form is no longer rendered: its mutation observer has no listener.
Cancel ==
  /\ dlg = "form"
  /\ (FIX_CANCEL => mut = "idle")
  /\ dlg' = "closed" /\ senderUp' = FALSE
  /\ UNCHANGED <<mut, resp, created, shown, lost>>

\* The response arrives. Hook-level onSuccess (invalidate the list) always runs;
\* the per-call onSuccess that shows the secret runs only while the form is mounted.
Respond ==
  /\ resp = "inflight"
  /\ resp' = "none" /\ mut' = "idle"
  /\ IF senderUp /\ dlg = "form"
       THEN /\ dlg' = "secret" /\ shown' = shown + 1 /\ senderUp' = FALSE /\ UNCHANGED lost
       ELSE /\ lost' = TRUE /\ UNCHANGED <<dlg, shown, senderUp>>
  /\ UNCHANGED created

\* Done / X on the secret step.
Done ==
  /\ dlg = "secret"
  /\ dlg' = "closed"
  /\ UNCHANGED <<mut, senderUp, resp, created, shown, lost>>

Next == OpenForm \/ Submit \/ Cancel \/ Respond \/ Done

Spec == Init /\ [][Next]_vars /\ WF_vars(Respond) /\ WF_vars(Done)

(* ------------------------------ Properties ----------------------------- *)

\* Every key the server created had its secret put on screen.
NoLostSecret == ~lost

\* The secret is on screen at most once per created key.
ShownAtMostOnce == shown <= created

\* One form instance sends at most one create request (no double submit).
NoDuplicateCreate == created <= 1

\* The secret step is reachable only after a key was created.
SecretImpliesCreated == dlg = "secret" => (created = 1 /\ shown = 1)
=============================================================================
