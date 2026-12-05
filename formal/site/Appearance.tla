--------------------------- MODULE Appearance ---------------------------
(***************************************************************************)
(* The color mode of the website: the stored mode, the inline script, the  *)
(* MutationObserver it installs, the hydration of <Theme>, the toggle and  *)
(* another tab writing the mode.                                           *)
(*                                                                         *)
(* Code modelled                                                           *)
(*   apps/site/src/components/appearance.ts:17     APPEARANCE_SCRIPT       *)
(*        (a(): read storage, set data-theme and style.colorScheme only if *)
(*        different; once, then a MutationObserver on data-theme + style)  *)
(*   appearance.ts:19-26   readStoredMode; :28-30 the store starts from    *)
(*        storage on the client; :36-41 useAppearanceMode serves "system"  *)
(*        as the SERVER snapshot, so hydration renders mode="system"       *)
(*   appearance.ts:43-53   setAppearanceMode: store, colorScheme, THEN     *)
(*        localStorage, all in one task                                    *)
(*   components/ThemeToggle.tsx:96-105  flip from what the page shows      *)
(*   routes/__root.tsx:62-67  <Theme mode={useAppearanceMode()}>           *)
(*   node_modules/@astryxdesign/core/src/theme/Theme.tsx:290-325           *)
(*        useRootThemeSync: layout effect removes/sets data-theme          *)
(*   node_modules/@astryxdesign/core/src/hooks/rootScrollStyles.ts:93-135  *)
(*        useScrollLock (Dialog, Drawer, ...) writes <html>.style          *)
(*                                                                         *)
(* Abstractions                                                            *)
(*   - Paint is only possible when the observer queue is empty: a          *)
(*     MutationObserver callback is a microtask, and the browser does not  *)
(*     paint between a task and its microtasks. This is an assumption about *)
(*     the event loop, not something the code can break.                   *)
(*   - The page's colours are those of <html data-theme>, falling back to  *)
(*     the OS scheme; the UA's color-scheme (inline style) is kept as a    *)
(*     second variable and checked the same way.                           *)
(*   - Any Theme effect run is treated as a write that queues a record     *)
(*     (cleanup removes data-theme, the effect sets it again).             *)
(*   - Only one other tab; it writes localStorage and nothing else (the    *)
(*     site has no `storage` event listener: appearance.ts subscribes to   *)
(*     its own store only).                                                *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS
  StorageOn,   \* FALSE: localStorage throws
  GlyphFollowsPage, \* FALSE = the code as it is (glyph look from the store, 'auto' = OS media query);
                    \* TRUE = proposed fix: glyph keyed on <html data-theme> like the page
  CrossTab,    \* TRUE: another tab may write the stored mode
  StorageListener, \* FALSE = the code as it is; TRUE = proposed fix: a `storage` event updates the store
  MaxOps       \* bound on environment actions

VARIABLES
  stored,   \* "none" | "light" | "dark" : localStorage "davloom-appearance"
  osDark,   \* BOOLEAN : prefers-color-scheme: dark
  dt,       \* "none" | "light" | "dark" : <html data-theme>
  cs,       \* "none" | "light" | "dark" : <html style.colorScheme>
  obsOn,    \* the MutationObserver is installed
  pending,  \* observer records are queued (its callback has not run)
  phase,    \* "head" | "ssr" | "hydrated" | "live"
  store,    \* "system" | "light" | "dark" : the client store
  rendered, \* "unset" | "system" | "light" | "dark" : the mode <Theme> last rendered
  flash,    \* a paint showed a theme other than the stored one
  glyphBad, \* a paint showed a toggle glyph (sun/moon) that disagrees with the page
  tgBefore, \* "none" | "light" | "dark" : what the page showed when the toggle was clicked
  deadClick,\* a toggle click that changed nothing on screen
  ops

vars == <<stored, osDark, dt, cs, obsOn, pending, phase, store, rendered, flash, glyphBad,
          tgBefore, deadClick, ops>>

Modes == {"none", "light", "dark"}

ReadStored == IF StorageOn THEN stored ELSE "none"
Display == IF dt /= "none" THEN dt ELSE IF osDark THEN "dark" ELSE "light"

\* ThemeToggle.tsx:16-35,70-105: the glyph's look is the store's mode; for "system" (also the
\* server snapshot used for the prerender and the first client render) it is "auto", which the
\* CSS resolves with @media (prefers-color-scheme), NOT with <html data-theme>.
Glyph == IF GlyphFollowsPage THEN Display
         ELSE IF rendered \in {"unset", "system"} THEN (IF osDark THEN "dark" ELSE "light")
         ELSE rendered

TypeOK ==
  /\ stored \in Modes /\ osDark \in BOOLEAN /\ dt \in Modes /\ cs \in Modes
  /\ obsOn \in BOOLEAN /\ pending \in BOOLEAN
  /\ phase \in {"head", "ssr", "hydrated", "live"}
  /\ store \in {"system", "light", "dark"}
  /\ rendered \in {"unset", "system", "light", "dark"}
  /\ flash \in BOOLEAN /\ glyphBad \in BOOLEAN /\ deadClick \in BOOLEAN /\ tgBefore \in Modes /\ ops \in 0..MaxOps

Init ==
  /\ stored \in Modes /\ osDark \in BOOLEAN
  /\ dt = "none" /\ cs = "none" \* prerendered <html> carries neither
  /\ obsOn = FALSE /\ pending = FALSE
  /\ phase = "head" /\ store = "system" /\ rendered = "unset"
  /\ flash = FALSE /\ glyphBad = FALSE /\ tgBefore = "none" /\ deadClick = FALSE /\ ops = 0

(* ---- the inline script: a() once, then observe (appearance.ts:17) ---- *)
RunScript ==
  /\ phase = "head"
  /\ LET m == ReadStored
     IN /\ dt' = IF m = "none" THEN dt ELSE m
        /\ cs' = IF m = "none" THEN cs ELSE m
  /\ obsOn' = TRUE
  /\ pending' = FALSE        \* a() ran before observe(): no records
  /\ phase' = "ssr"
  /\ UNCHANGED <<stored, osDark, store, rendered, flash, glyphBad, tgBefore, deadClick, ops>>

(* ---- the observer callback a(): re-apply the stored mode ---- *)
ObserverRun ==
  /\ obsOn /\ pending
  /\ LET m == ReadStored
         newDt == IF m = "none" THEN dt ELSE m
         newCs == IF m = "none" THEN cs ELSE m
     IN /\ dt' = newDt /\ cs' = newCs
        \* the guards `getAttribute !== m` / `style.colorScheme !== m` make a no-op write
        \* queue no record; only a real change does
        /\ pending' = (newDt /= dt \/ newCs /= cs)
  /\ UNCHANGED <<stored, osDark, obsOn, phase, store, rendered, flash, glyphBad, tgBefore, deadClick, ops>>

(* ---- hydration (root.tsx:62-67, appearance.ts:36-41) ---- *)
\* The client store reads storage at module evaluation; hydration renders the server snapshot,
\* "system", so <Theme>'s layout effect removes data-theme.
Hydrate ==
  /\ phase = "ssr"
  /\ store' = IF ReadStored = "none" THEN "system" ELSE ReadStored
  /\ rendered' = "system"
  /\ dt' = "none"
  /\ pending' = (pending \/ (obsOn /\ dt /= "none"))
  /\ phase' = "hydrated"
  /\ UNCHANGED <<stored, osDark, cs, obsOn, flash, glyphBad, tgBefore, deadClick, ops>>

\* <Theme> renders the mode of the store: a layout effect writes data-theme (and, with a
\* changed mode, removes it first). Also what happens after a toggle.
Rerender ==
  /\ (phase = "hydrated" \/ (phase = "live" /\ rendered /= store))
  /\ rendered' = store
  /\ dt' = IF store = "system" THEN "none" ELSE store
  /\ pending' = (pending \/ obsOn)
  /\ phase' = "live"
  /\ UNCHANGED <<stored, osDark, cs, obsOn, store, flash, glyphBad, tgBefore, deadClick, ops>>

(* ---- the toggle (ThemeToggle.tsx:96-105, appearance.ts:43-53) ---- *)
\* A second click needs a frame between it and the first (a human cannot click twice in 16 ms):
\* `tgBefore = "none"` means the previous toggle has been painted.
Toggle ==
  /\ phase = "live" /\ ops < MaxOps /\ tgBefore = "none"
  /\ LET showsDark == IF store = "system" THEN osDark ELSE store = "dark"
         new == IF showsDark THEN "light" ELSE "dark"
     IN /\ store' = new
        /\ cs' = new
        /\ stored' = IF StorageOn THEN new ELSE stored
        /\ tgBefore' = Display
        \* useSyncExternalStore re-renders synchronously, so <Theme>'s layout effect runs in
        \* the same task as the click: data-theme follows the store before any paint.
        /\ rendered' = new /\ dt' = new
  /\ pending' = (pending \/ obsOn)
  /\ ops' = ops + 1
  /\ UNCHANGED <<osDark, obsOn, phase, flash, glyphBad, deadClick>>

(* ---- environment ---- *)
\* Another tab wrote the stored mode. No listener reacts.
OtherTab(v) ==
  \* not in the same frame as a click whose paint is still due (that would be a different test)
  /\ CrossTab /\ phase \in {"ssr", "hydrated", "live"} /\ ops < MaxOps /\ v /= stored /\ tgBefore = "none"
  /\ stored' = v /\ ops' = ops + 1
  /\ IF StorageListener
       THEN \* the proposed fix: a `storage` listener calls the same path as setAppearanceMode
            /\ store' = IF v = "none" THEN "system" ELSE v
            /\ rendered' = store' /\ cs' = IF v = "none" THEN "none" ELSE v
            /\ dt' = IF v = "none" THEN "none" ELSE v
            /\ pending' = (pending \/ obsOn)
       ELSE UNCHANGED <<store, rendered, cs, dt, pending>>
  /\ UNCHANGED <<osDark, obsOn, phase, flash, glyphBad, tgBefore, deadClick>>

\* Something else writes <html>'s style or data-theme: a Dialog's scroll lock (the search
\* palette), Theme's reduced-motion property, ...
RootMutation ==
  /\ obsOn /\ ops < MaxOps
  /\ pending' = TRUE /\ ops' = ops + 1
  /\ UNCHANGED <<stored, osDark, dt, cs, obsOn, phase, store, rendered, flash, glyphBad, tgBefore, deadClick>>

OsFlip ==
  /\ ops < MaxOps
  /\ osDark' = ~osDark /\ ops' = ops + 1
  /\ UNCHANGED <<stored, dt, cs, obsOn, pending, phase, store, rendered, flash, glyphBad, tgBefore, deadClick>>

\* The browser paints. Records are delivered first (microtasks), so pending must be empty.
Paint ==
  /\ phase /= "head" /\ ~pending
  /\ flash' = (flash \/ (ReadStored /= "none" /\ Display /= ReadStored))
  /\ glyphBad' = (glyphBad \/ Glyph /= Display)
  /\ deadClick' = (deadClick \/ (tgBefore /= "none" /\ Display = tgBefore))
  /\ tgBefore' = "none"
  /\ UNCHANGED <<stored, osDark, dt, cs, obsOn, pending, phase, store, rendered, ops>>

Settled == ops = MaxOps /\ ~pending /\ (phase = "live") /\ rendered = store /\ UNCHANGED vars

Next == RunScript \/ ObserverRun \/ Hydrate \/ Rerender \/ Toggle \/ RootMutation \/ OsFlip
        \/ (\E v \in Modes : OtherTab(v)) \/ Paint \/ Settled

Fairness == WF_vars(ObserverRun) /\ WF_vars(RunScript) /\ WF_vars(Hydrate) /\ WF_vars(Rerender)
Spec == Init /\ [][Next]_vars /\ Fairness

(* ---------------- properties ---------------- *)

\* No flash of the wrong theme: whenever a mode is stored, every paint shows it.
NoFlash == ~flash

\* The first paint is never before the script: Paint is disabled in "head" (render-blocking
\* inline script). Checked by the mutant that removes it.

\* The observer always settles: a() writes only when something differs, so records stop.
Quiesces == pending ~> ~pending

\* When the page is idle, what the toggle shows (the store) is what the page displays.
StoreMatchesDisplay ==
  (phase = "live" /\ ~pending /\ rendered = store /\ store /= "system") => Display = store

\* The sun/moon glyph always shows what the page shows (and so never animates on load).
NoWrongGlyph == ~glyphBad

\* A toggle click always changes what is on screen.
NoDeadClick == ~deadClick

=========================================================================
