---------------------------- MODULE Lang_L1_redirectLoops ----------------------------
(***************************************************************************)
(* The language of the website: the inline script that runs before the    *)
(* body is parsed, the language switcher, and the stored choice.           *)
(*                                                                         *)
(* Code modelled                                                           *)
(*   apps/site/src/i18n/locale.ts:48-69   applyLanguage (inline, in head)  *)
(*   apps/site/src/i18n/locale.ts:72      LANGUAGE_SCRIPT                  *)
(*   apps/site/src/routes/__root.tsx:35-36 script order in <head>          *)
(*   apps/site/src/i18n/store.ts          rememberLanguage (localStorage)  *)
(*   apps/site/src/components/LanguageSwitch.tsx:23-47 switcher, hashIn()  *)
(*   node_modules/@astryxdesign/core/src/DropdownMenu/DropdownMenuItem.tsx *)
(*        :222-237  a modified click (ctrl/cmd/shift) skips the item's     *)
(*        onClick, so rememberLanguage does NOT run for it; :248-258 a     *)
(*        middle click is auxclick only.                                   *)
(*                                                                         *)
(* Abstractions                                                            *)
(*   - A page is only its language ("en" | "zh"); the path, the query and  *)
(*     the 404 pages are one more page of the same language. The script    *)
(*     only looks at the first path segment, so this loses nothing for it. *)
(*   - "hash" is the language whose heading ids the URL fragment uses      *)
(*     ("none" = no fragment). 52 of the 55 headings of the site have a    *)
(*     different id in Chinese (scratch check, README).                    *)
(*   - location.replace is two steps: the script decides ("redirecting",   *)
(*     the old document is still alive) and the new document arrives.      *)
(*   - One tab. Another tab writing localStorage only matters at the next  *)
(*     load, and the script reads storage at every load.                   *)
(*   - Browser language (bz) is fixed for a behavior (navigator.languages  *)
(*     has a zh tag). Garbage stored values behave like "none"/"en"/"zh"   *)
(*     by the code's own test and add nothing.                             *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS
  StorageOn,          \* FALSE = localStorage throws (private window, blocked)
  MaxOps,             \* bound on user actions
  RedirectMapsHash    \* FALSE = the code as it is; TRUE = the proposed fix

VARIABLES
  stored,   \* "none" | "en" | "zh": what localStorage holds
  bz,       \* BOOLEAN: the browser prefers Chinese
  url,      \* "en" | "zh": language of the address of the current document
  hash,     \* "none" | "en" | "zh": language of the fragment's heading id
  phase,    \* "head" | "parsed" | "redirecting" | "settled"
  hops,     \* redirects since the last user-initiated load
  ops,      \* user actions so far
  intended, \* "none" | "en" | "zh": language the reader explicitly picked in the switcher
  oldHydrated \* the document that is being replaced hydrated and set data-hydrated

vars == <<stored, bz, url, hash, phase, hops, ops, intended, oldHydrated>>

Langs == {"en", "zh"}
Other(l) == IF l = "en" THEN "zh" ELSE "en"

ReadStored == IF StorageOn THEN stored ELSE "none"

\* locale.ts:58-66. `stored === "zh-CN" || (stored !== "en" && browserWantsChinese)` -> zh
\* branch; `stored === "en"` -> en branch; otherwise stay.
Desired(s, b) ==
  IF s = "zh" \/ (s /= "en" /\ b) THEN "zh"
  ELSE IF s = "en" THEN "en"
  ELSE "none"

TypeOK ==
  /\ stored \in {"none", "en", "zh"}
  /\ bz \in BOOLEAN
  /\ url \in Langs
  /\ hash \in {"none", "en", "zh"}
  /\ phase \in {"head", "parsed", "redirecting", "settled"}
  /\ hops \in 0..5
  /\ ops \in 0..MaxOps
  /\ intended \in {"none", "en", "zh"}
  /\ oldHydrated \in BOOLEAN

Init ==
  /\ stored \in {"none", "en", "zh"}
  /\ bz \in BOOLEAN
  /\ url \in Langs
  /\ hash \in {"none"}
  /\ phase = "head"      \* the first load of the session
  /\ hops = 0
  /\ ops = 0
  /\ intended = "none"
  /\ oldHydrated = FALSE

(* ---------------- the inline script (locale.ts:48-69) ---------------- *)

\* The script runs once per document, in <head>, before the body is parsed.
ApplyLanguage ==
  /\ phase = "head"
  /\ LET d == Desired(ReadStored, bz)
     IN IF d /= "none"
          THEN /\ phase' = "redirecting"      \* location.replace(target + search + hash)
               /\ hops' = IF hops = 5 THEN 5 ELSE hops + 1     \* saturating, keeps mutants finite
          ELSE /\ phase' = "parsed"
               /\ hops' = hops
  /\ UNCHANGED <<stored, bz, url, hash, ops, intended, oldHydrated>>

\* The new document arrives at the target. The script keeps the fragment as it is
\* (locale.ts:67); the fix would map it, as the switcher does.
NewDocument ==
  /\ phase = "redirecting"
  /\ url' = Desired(ReadStored, bz)
  /\ hash' = IF RedirectMapsHash /\ hash /= "none" THEN url' ELSE hash
  /\ phase' = "head"
  /\ oldHydrated' = FALSE
  /\ UNCHANGED <<stored, bz, hops, ops, intended>>

\* The old document is still running while the navigation is pending: module scripts that
\* were already parsed may hydrate it and set data-hydrated on a page that is about to go.
DoomedHydrate ==
  /\ phase = "redirecting"
  /\ oldHydrated' = TRUE
  /\ UNCHANGED <<stored, bz, url, hash, phase, hops, ops, intended>>

Hydrate ==
  /\ phase = "parsed"
  /\ phase' = "settled"
  /\ UNCHANGED <<stored, bz, url, hash, hops, ops, intended, oldHydrated>>

(* ---------------- the reader ---------------- *)

\* A typed address, a search result, a shared link: a full load of any page, with a fragment
\* of that page's own language, and no language chosen in the switcher.
UserLoad(l, h) ==
  /\ phase = "settled" /\ ops < MaxOps
  /\ url' = l /\ hash' = h
  /\ phase' = "head" /\ hops' = 0 /\ ops' = ops + 1
  /\ intended' = "none"
  /\ UNCHANGED <<stored, bz, oldHydrated>>

Reload ==
  /\ phase = "settled" /\ ops < MaxOps
  /\ phase' = "head" /\ hops' = 0 /\ ops' = ops + 1
  /\ UNCHANGED <<stored, bz, url, hash, intended, oldHydrated>>

\* LanguageSwitch.tsx:43-45: onClick = rememberLanguage(locale), then the router navigates to
\* withLocale(base, locale) + hashIn(locale) with no document load (RouterLink.tsx:25-31).
SwitchClick(l) ==
  /\ phase = "settled" /\ ops < MaxOps /\ l /= url
  /\ stored' = IF StorageOn THEN l ELSE stored
  /\ url' = l
  /\ hash' = IF hash = "none" THEN "none" ELSE l      \* anchorAcross maps the heading id
  /\ intended' = l /\ ops' = ops + 1
  /\ UNCHANGED <<bz, phase, hops, oldHydrated>>

\* ctrl/cmd/shift-click or middle click on the language item: the browser opens the address
\* in a new tab (DropdownMenuItem.tsx:229-233, 251-253) and rememberLanguage is skipped.
\* The new tab is a fresh document load at the item's href.
ModifiedClick(l) ==
  /\ phase = "settled" /\ ops < MaxOps /\ l /= url
  /\ url' = l
  /\ hash' = IF hash = "none" THEN "none" ELSE l
  /\ phase' = "head" /\ hops' = 0 /\ ops' = ops + 1
  /\ intended' = l
  /\ UNCHANGED <<stored, bz, oldHydrated>>

\* Nothing left to do: the bounded session is over (avoids a spurious deadlock report).
Done == ops = MaxOps /\ phase = "settled" /\ UNCHANGED vars

Next ==
  \/ Done
  \/ ApplyLanguage \/ NewDocument \/ DoomedHydrate \/ Hydrate
  \/ \E l \in Langs, h \in {"none", "en", "zh"} : (h = "none" \/ h = l) /\ UserLoad(l, h)
  \/ Reload
  \/ \E l \in Langs : SwitchClick(l) \/ ModifiedClick(l)

\* The same machine without ModifiedClick: only plain clicks on the switcher.
NextPlain ==
  \/ Done
  \/ ApplyLanguage \/ NewDocument \/ DoomedHydrate \/ Hydrate
  \/ \E l \in Langs, h \in {"none", "en", "zh"} : (h = "none" \/ h = l) /\ UserLoad(l, h)
  \/ Reload
  \/ \E l \in Langs : SwitchClick(l)

Fairness == WF_vars(ApplyLanguage) /\ WF_vars(NewDocument) /\ WF_vars(Hydrate)

Spec == Init /\ [][Next]_vars /\ Fairness
SpecPlain == Init /\ [][NextPlain]_vars /\ Fairness

(* ---------------- properties ---------------- *)

\* A redirect never chains: one hop per document load chosen by the reader.
HopsBounded == hops <= 1

\* A reader whose storage has no choice and whose browser does not prefer Chinese is never
\* turned away from the page they opened (locale.ts doc comment, 41-45).
NeverTurnedAway == (ReadStored = "none" /\ ~bz) => phase /= "redirecting"

\* The stored choice wins over the address (only meaningful when storage works).
StoredWins ==
  (phase = "settled" /\ ReadStored /= "none" /\ intended = "none")
    => url = ReadStored

\* What the reader picked in the switcher is what they see, also after a reload or in a new tab.
IntentHonoured == (phase = "settled" /\ intended /= "none") => url = intended

\* The fragment points at a heading that exists in the page's language.
AnchorMatchesPage == (phase = "settled") => (hash = "none" \/ hash = url)

\* The inline script's redirect always ends: every document load eventually settles.
Settles == (phase /= "settled") ~> (phase = "settled")

\* The document that was thrown away never reports "hydrated" (a test hazard, see README).
NoDoomedHydration == ~oldHydrated

=========================================================================
