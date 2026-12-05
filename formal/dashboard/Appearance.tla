----------------------------- MODULE Appearance -----------------------------
(***************************************************************************)
(* Theme mode (and, identically, the language choice) across two tabs.     *)
(*                                                                         *)
(* Code modeled                                                            *)
(*   apps/web/src/features/appearance/store.ts                              *)
(*     :12-19  readStoredMode()  reads localStorage                         *)
(*     :21     module store seeded from storage when the bundle loads       *)
(*     :31-43  `storage` listener: mode = readStoredMode() (it IGNORES the  *)
(*             event's own value and re-reads storage)                      *)
(*     :59-71  setAppearanceMode: store, color-scheme, localStorage write   *)
(*   apps/web/src/features/i18n/store.ts:46-56,76-87  the same for language  *)
(*                                                                         *)
(* Abstracted away: first-paint script, hydration with "system", the        *)
(* `languagechange` event, localStorage being unavailable (then the choice  *)
(* applies to that tab only, as the code comments say).                     *)
(*                                                                         *)
(* RE_READ: TRUE = the listener re-reads storage (as is). FALSE = it takes  *)
(* event.newValue (mutants/Appearance_UseEventValue).                       *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Tabs, Modes, RE_READ

VARIABLES stored, st, ev
vars == <<stored, st, ev>>

\* "storage" events are delivered to the OTHER tabs, in order, possibly late.
Init == /\ stored \in Modes /\ st = [t \in Tabs |-> stored] /\ ev = [t \in Tabs |-> <<>>]

Set(t, m) ==
  /\ m # stored
  /\ stored' = m
  /\ st' = [st EXCEPT ![t] = m]
  /\ ev' = [u \in Tabs |-> IF u = t THEN ev[u] ELSE Append(ev[u], m)]

Deliver(t) ==
  /\ ev[t] # <<>>
  /\ st' = [st EXCEPT ![t] = IF RE_READ THEN stored ELSE Head(ev[t])]
  /\ ev' = [ev EXCEPT ![t] = Tail(ev[t])]
  /\ UNCHANGED stored

Next == \E t \in Tabs : (\E m \in Modes : Set(t, m)) \/ Deliver(t)

Spec == Init /\ [][Next]_vars /\ \A t \in Tabs : WF_vars(Deliver(t))

\* Bound the writes so the state space is finite (every write appends events).
BoundedEvents == \A t \in Tabs : Len(ev[t]) <= 3

(* ------------------------------ Properties ----------------------------- *)

\* Once every event is delivered, all tabs show the stored choice.
Converged == (\A t \in Tabs : ev[t] = <<>>) => (\A t \in Tabs : st[t] = stored)

\* Eventually quiet tabs agree (liveness form).
EventuallyAgree == []<>(\A t \in Tabs : ev[t] = <<>>) => <>[](\A t \in Tabs : st[t] = stored)
=============================================================================
