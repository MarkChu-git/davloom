----------------------------- MODULE Nav_M2_wrongVisit -----------------------------
(***************************************************************************)
(* The phone navigation menu: open/closed state keyed by the page's        *)
(* pathname, across client-side navigations (links, Back/Forward).         *)
(*                                                                         *)
(* Code modelled                                                           *)
(*   apps/site/src/components/SiteShell.tsx:101-104                        *)
(*     const [menuPath, setMenuPath] = useState<string | undefined>()      *)
(*   SiteShell.tsx:150-154                                                  *)
(*     isOpen={menuPath === path}                                           *)
(*     onOpenChange={(o) => setMenuPath(o ? path : undefined)}              *)
(*   components/NavMenu.tsx:73-130  Popover with controlled isOpen          *)
(*   components/RouterLink.tsx:25-31 router.navigate({ href })              *)
(*   routes/{-$locale}/docs/$.tsx   every documentation page is the SAME    *)
(*     route and component (DocView -> SiteShell); TanStack Router keeps   *)
(*     a route component mounted when only its params change, so the       *)
(*     SiteShell instance (and its useState) survives A -> B within a      *)
(*     route. A different route (landing, reference index) mounts a new    *)
(*     SiteShell: state lost.                                               *)
(*   node_modules/@astryxdesign/core/src/Popover/Popover.tsx:345-500 only   *)
(*     light-dismiss (outside click, Escape) closes it; no close on link.  *)
(*                                                                         *)
(* Abstractions                                                            *)
(*   - Three pages: A and B share a route (shell survives), C is another    *)
(*     route (shell remounts). Hash-only navigations keep pathname.        *)
(*   - "visit" counts location changes; a Back to A is a new visit.         *)
(*   - Astryx's popover animation and focus handling are not modelled.     *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS FixOnNavigate, MaxOps  \* FALSE = the code as it is; TRUE = menuPath cleared on every navigation

VARIABLES path, menuPath, visit, openedVisit, lastNav, ops

vars == <<path, menuPath, visit, openedVisit, lastNav, ops>>

Pages == {"A", "B", "C"}
Route(p) == IF p = "C" THEN "other" ELSE "docs"
IsOpen == menuPath = path

TypeOK ==
  /\ path \in Pages /\ menuPath \in Pages \cup {"none"}
  /\ visit \in 0..MaxOps /\ openedVisit \in 0..MaxOps /\ ops \in 0..MaxOps
  /\ lastNav \in {"none", "same", "move"}

Init == path = "A" /\ menuPath = "none" /\ visit = 0 /\ openedVisit = 0 /\ lastNav = "none" /\ ops = 0

\* The menu button: setMenuPath(isOpen ? path : undefined)
UserOpen == /\ ops < MaxOps /\ ~IsOpen
            /\ menuPath' = path /\ openedVisit' = 0 /\ ops' = ops + 1
            /\ lastNav' = "none" /\ UNCHANGED <<path, visit>>
UserClose == /\ ops < MaxOps /\ IsOpen
             /\ menuPath' = "none" /\ ops' = ops + 1
             /\ lastNav' = "none" /\ UNCHANGED <<path, visit, openedVisit>>

\* A link (in the menu or elsewhere), the palette, or Back/Forward moves to page p.
Navigate(p) ==
  /\ ops < MaxOps
  /\ path' = p /\ visit' = (IF p = path THEN visit ELSE visit + 1) /\ ops' = ops + 1
  /\ lastNav' = IF p = path THEN "same" ELSE "move"
  /\ menuPath' = IF Route(p) /= Route(path) \/ FixOnNavigate THEN "none" ELSE menuPath
  /\ UNCHANGED openedVisit

Done == ops = MaxOps /\ UNCHANGED vars

Next == UserOpen \/ UserClose \/ (\E p \in Pages : Navigate(p)) \/ Done
Spec == Init /\ [][Next]_vars

(* ---------------- properties ---------------- *)

\* The menu is open only on the page visit where the reader opened it (a visit ends when the
\* pathname changes; Back to an earlier page is a new visit).
OpenOnlyWhereOpened == IsOpen => openedVisit = visit

\* Moving to another page leaves the menu closed (e2e menu.spec.ts "closes when a link in it is
\* followed").
MovingCloses == [][ (lastNav' = "move") => menuPath' /= path' ]_vars

\* Mounting another route always starts closed (state of the old SiteShell is gone).
RemountCloses == [][ (Route(path') /= Route(path)) => menuPath' = "none" ]_vars

\* Following a link to the page that is already shown closes the menu too.
LinkToSamePageCloses == [][ (lastNav' = "same") => menuPath' /= path' ]_vars

=========================================================================
