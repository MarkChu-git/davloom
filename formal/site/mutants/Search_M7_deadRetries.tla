------------------------- MODULE Search_M7_deadRetries -------------------------
(***************************************************************************)
(* The search palette: its lazy chunk (not loaded / loading / failed /      *)
(* loaded), open and closed, the "/" and Ctrl+K shortcut, and the life of   *)
(* the keydown listener across page changes.                               *)
(*                                                                         *)
(* Code modelled                                                           *)
(*   apps/site/src/components/SiteShell.tsx:43-45  loadSearchPalette and    *)
(*        the lazyOptional SearchPalette                                    *)
(*   SiteShell.tsx:47-72   useSearchShortcut: window keydown listener,      *)
(*        effect cleanup; "/" only when not typing and with no modifier,    *)
(*        Ctrl/Cmd+K always; both call preventDefault                       *)
(*   SiteShell.tsx:92-100  openSearch sets hasSearched and isSearching      *)
(*   SiteShell.tsx:101-104 menu/searching state belongs to the SiteShell    *)
(*        instance (lost when it unmounts)                                  *)
(*   SiteShell.tsx:175-179 the palette is rendered once hasSearched, in     *)
(*        <Suspense fallback={null}>                                        *)
(*   SiteShell.tsx:149     SearchTrigger onIntent -> void loadSearchPalette() *)
(*   components/lazyOptional.ts:9-15  a rejected import becomes a palette   *)
(*        that renders nothing; React.lazy caches the outcome for good      *)
(*   components/SearchPalette.tsx:46-50  a chosen result closes the palette  *)
(*        and navigates                                                     *)
(*                                                                         *)
(* Abstractions                                                            *)
(*   - Astryx's CommandPalette (focus trap, focus return, Escape) is a      *)
(*     black box: "visible" means it is rendered with isOpen. FOCUS RETURN  *)
(*     IS NOT MODELLED.                                                     *)
(*   - A page change unmounts the SiteShell (a different route component)   *)
(*     and mounts a new one. Between two pages of the same route the shell *)
(*     survives; that case is the NavMenu model.                            *)
(*   - A failed fetch may be followed by a successful one in the browser;   *)
(*     React.lazy does not retry, so only the first outcome counts.         *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxOps

VARIABLES
  mounted,       \* the SiteShell instance is alive
  listeners,     \* keydown listeners on window
  hasSearched, isSearching,
  lazyS,         \* React.lazy: "unstarted" | "pending" | "ready" | "dead"
  chunk,         \* the network fetch behind it: "idle" | "ok" | "fail"
  intentS,       \* the hover/focus preload: "none" | "loading" | "ok" | "fail"
  lastKey, lastTyping, lastPrevented,   \* the last keydown: kind, typing in a field, preventDefault
  deadShortcut,  \* a shortcut was swallowed while the palette cannot open
  ops

vars == <<mounted, listeners, hasSearched, isSearching, lazyS, chunk, intentS,
          lastKey, lastTyping, lastPrevented, deadShortcut, ops>>

Visible == mounted /\ hasSearched /\ isSearching /\ lazyS = "ready"

TypeOK ==
  /\ mounted \in BOOLEAN /\ listeners \in 0..3
  /\ hasSearched \in BOOLEAN /\ isSearching \in BOOLEAN
  /\ lazyS \in {"unstarted", "pending", "ready", "dead"}
  /\ chunk \in {"idle", "ok", "fail"} /\ intentS \in {"none", "loading", "ok", "fail"}
  /\ lastKey \in {"none", "slash", "slashMod", "ctrlK"} /\ lastTyping \in BOOLEAN
  /\ lastPrevented \in BOOLEAN /\ deadShortcut \in BOOLEAN /\ ops \in 0..MaxOps

Init ==
  /\ mounted = FALSE /\ listeners = 0
  /\ hasSearched = FALSE /\ isSearching = FALSE
  /\ lazyS = "unstarted" /\ chunk = "idle" /\ intentS = "none"
  /\ lastKey = "none" /\ lastTyping = FALSE /\ lastPrevented = FALSE
  /\ deadShortcut = FALSE /\ ops = 0

(* ---- lifecycle of one SiteShell (effect: add listener, return: remove) ---- *)
Mount ==
  /\ ~mounted /\ ops < MaxOps
  /\ mounted' = TRUE /\ listeners' = listeners + 1
  /\ hasSearched' = FALSE /\ isSearching' = FALSE      \* fresh useState
  /\ ops' = ops + 1
  /\ UNCHANGED <<lazyS, chunk, intentS, lastKey, lastTyping, lastPrevented, deadShortcut>>

Unmount ==
  /\ mounted
  /\ mounted' = FALSE /\ listeners' = listeners - 1
  /\ hasSearched' = FALSE /\ isSearching' = FALSE
  /\ UNCHANGED <<lazyS, chunk, intentS, lastKey, lastTyping, lastPrevented, deadShortcut, ops>>

\* openSearch: setHasSearched(true); setIsSearching(true)
Open ==
  /\ hasSearched' = TRUE /\ isSearching' = TRUE

(* ---- keys ---- *)
Key(kind, typing) ==
  /\ mounted /\ listeners >= 1 /\ ops < MaxOps
  /\ lastKey' = kind /\ lastTyping' = typing
  /\ ops' = ops + 1
  /\ \/ /\ kind = "ctrlK"                              \* any target, preventDefault, open
        /\ lastPrevented' = TRUE /\ Open
     \/ /\ kind = "slash" /\ ~typing                   \* "/" outside a field, no modifier
        /\ lastPrevented' = TRUE /\ Open
     \/ /\ (kind = "slashMod" \/ (kind = "slash" /\ typing))   \* left to the browser / the field
        /\ lastPrevented' = FALSE
        /\ UNCHANGED <<hasSearched, isSearching>>
  /\ deadShortcut' = (deadShortcut \/ (lastPrevented' /\ lazyS = "dead"))
  /\ UNCHANGED <<mounted, listeners, lazyS, chunk, intentS>>

\* A click on the trigger button.
ClickTrigger ==
  /\ mounted /\ ops < MaxOps
  /\ Open /\ ops' = ops + 1
  /\ deadShortcut' = (deadShortcut \/ lazyS = "dead")
  /\ UNCHANGED <<mounted, listeners, lazyS, chunk, intentS, lastKey, lastTyping, lastPrevented>>

\* Escape, a click outside, or a chosen result: isSearching false (a result also navigates).
Close ==
  /\ mounted /\ isSearching
  /\ isSearching' = FALSE
  /\ UNCHANGED <<mounted, listeners, hasSearched, lazyS, chunk, intentS, lastKey, lastTyping,
                 lastPrevented, deadShortcut, ops>>

(* ---- the chunk ---- *)
\* The palette is rendered for the first time: React.lazy calls the factory.
LazyStart ==
  /\ mounted /\ hasSearched /\ lazyS = "unstarted"
  /\ lazyS' = "pending"
  /\ UNCHANGED <<mounted, listeners, hasSearched, isSearching, chunk, intentS, lastKey,
                 lastTyping, lastPrevented, deadShortcut, ops>>

\* import() settles: it succeeds if the preload already did, otherwise it may fail.
FetchDone(outcome) ==
  /\ lazyS = "pending" /\ chunk = "idle"
  /\ outcome = "ok" \/ intentS /= "ok"
  /\ chunk' = outcome
  /\ UNCHANGED <<mounted, listeners, hasSearched, isSearching, lazyS, intentS, lastKey,
                 lastTyping, lastPrevented, deadShortcut, ops>>

LazyResolve ==
  /\ lazyS = "pending" /\ chunk /= "idle"
  /\ lazyS' = IF chunk = "ok" THEN "ready" ELSE "dead"   \* lazyOptional: rejection -> () => null
  /\ UNCHANGED <<mounted, listeners, hasSearched, isSearching, chunk, intentS, lastKey,
                 lastTyping, lastPrevented, deadShortcut, ops>>

\* The pointer or the keyboard reaches the trigger: `void loadSearchPalette()`.
Intent ==
  /\ mounted /\ intentS = "none"
  /\ intentS' = "loading"
  /\ UNCHANGED <<mounted, listeners, hasSearched, isSearching, lazyS, chunk, lastKey,
                 lastTyping, lastPrevented, deadShortcut, ops>>
IntentDone(outcome) ==
  /\ intentS = "loading"
  /\ intentS' = outcome
  /\ UNCHANGED <<mounted, listeners, hasSearched, isSearching, lazyS, chunk, lastKey,
                 lastTyping, lastPrevented, deadShortcut, ops>>

Settled == ops = MaxOps /\ UNCHANGED vars

Revive == /\ lazyS = "dead" /\ lazyS' = "unstarted" /\ chunk' = "idle"
  /\ UNCHANGED <<mounted, listeners, hasSearched, isSearching, intentS, lastKey, lastTyping,
                 lastPrevented, deadShortcut, ops>>

Next == Revive \/ Mount \/ Unmount \/ ClickTrigger \/ Close \/ LazyStart \/ LazyResolve \/ Intent
        \/ (\E k \in {"ctrlK", "slash", "slashMod"}, t \in BOOLEAN : Key(k, t))
        \/ (\E o \in {"ok", "fail"} : FetchDone(o) \/ IntentDone(o))
        \/ Settled

Fairness == WF_vars(LazyStart) /\ WF_vars(LazyResolve) /\ WF_vars(\E o \in {"ok", "fail"} : FetchDone(o))
Spec == Init /\ [][Next]_vars /\ Fairness

(* ---------------- properties ---------------- *)

\* Exactly one keydown listener while a shell is mounted, none after: no leak, no double.
ListenerExact == listeners = (IF mounted THEN 1 ELSE 0)

\* The open/closed state lives in the SiteShell instance: nothing is open without a shell.
StateDiesWithShell == (hasSearched \/ isSearching) => mounted

\* "/" typed in a field and "/" with a modifier are never swallowed.
SlashLeftAlone == ~(lastKey = "slashMod" /\ lastPrevented) /\ ~(lastKey = "slash" /\ lastTyping /\ lastPrevented)

\* A shortcut that was taken eventually shows the palette, unless the chunk failed or the
\* reader moved on.
ShortcutOpens ==
  (mounted /\ hasSearched /\ isSearching /\ lazyS /= "dead")
    ~> (Visible \/ ~mounted \/ ~isSearching \/ lazyS = "dead")

\* After the chunk failed, no key is taken for a palette that cannot appear.
NoDeadShortcut == ~deadShortcut

\* A failure of the first fetch is final for the page's life (React.lazy keeps it).
DeadIsFinal == [][lazyS = "dead" => lazyS' = "dead"]_vars

=========================================================================
