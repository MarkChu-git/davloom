------------------------------ MODULE Selection_KeepAfterDelete ------------------------------
(***************************************************************************)
(* File Explorer: the row selection against listing refreshes, and what a   *)
(* bulk Delete / Move then acts on.                                         *)
(*                                                                         *)
(* Code modeled (apps/web/src/features/files/FileExplorerPage.tsx)          *)
(*   :198      const [selectedKeys, setSelectedKeys] = useState<Set<string>>*)
(*   :207-227  listing = useQuery([dav, "list", path]); entries            *)
(*   :288-292  `selected` = selectedKeys filtered to the rows on screen     *)
(*             (the comment says: "only ever names rows on screen")         *)
(*   :294-300  useTableSelectionState({selectedKeys: selected,              *)
(*             setSelectedKeys}) -- Astryx's onSelectItem does              *)
(*             setSelectedKeys(prev => new Set(prev) + id): it grows the    *)
(*             RAW state, not the filtered set (node_modules/@astryxdesign/ *)
(*             core/dist/Table/plugins/selection/useTableSelectionState.js  *)
(*             :95-107)                                                     *)
(*   :349-355  refresh() = invalidate dav, overview, backends               *)
(*   :474-478  rename remaps the raw set                                    *)
(*   :534-537  move: raw set cleared only when every name moved             *)
(*   :553-575  openDelete(names): names captured at click, deleted by NAME  *)
(*   :968-971  typing in the search clears the raw set                      *)
(*   routes/_app/_dashboard/files.tsx:11  <FileExplorerPage key={path}>    *)
(*             remounts per folder, so the raw set never crosses folders    *)
(*                                                                         *)
(* Abstracted away: sorting, search, windowing (selection sees every row),  *)
(* kinds, the server round trips (a listing is a snapshot of `srv`).        *)
(*                                                                         *)
(* FIX_PRUNE: FALSE = as is. TRUE = the raw set is intersected with the     *)
(* listing whenever the listing changes (e.g. an effect, or storing only    *)
(* the filtered set).                                                       *)
(***************************************************************************)
EXTENDS FiniteSets

CONSTANTS Names, FIX_PRUNE

VARIABLES
  srv,      \* names that exist in the folder on the server
  view,     \* names of the listing on screen (query cache data)
  raw,      \* selectedKeys state
  picked,   \* oracle: names the user ticked since the row last appeared
  confirm,  \* names captured by an open "Delete?" confirmation ({} = none open)
  cp        \* oracle: what the person had ticked when the confirmation opened

vars == <<srv, view, raw, picked, confirm, cp>>

shown == raw \cap view   \* `selected` memo (line 289-292): what the rows display as ticked

Init == /\ srv = {} /\ view = {} /\ raw = {} /\ picked = {} /\ confirm = {} /\ cp = {}

\* Another client, an upload, a create, a move into the folder ...
ServerAdd(n) == /\ n \notin srv /\ srv' = srv \cup {n} /\ UNCHANGED <<view, raw, picked, confirm, cp>>

\* Another client, a delete, a move out of the folder (also: the part of a
\* partly failed Move that went through) ...
ServerRemove(n) == /\ n \in srv /\ srv' = srv \ {n} /\ UNCHANGED <<view, raw, picked, confirm, cp>>

\* The listing is read again (invalidate after a change, window focus, ...).
Refresh ==
  /\ view' = srv
  /\ picked' = picked \cap srv                       \* a row that left is no longer ticked by the person
  /\ raw' = IF FIX_PRUNE THEN raw \cap srv ELSE raw  \* shipped code: the raw set keeps names that left
  /\ UNCHANGED <<srv, confirm, cp>>

\* The person ticks / unticks a visible row.
\* ASSUMPTION (not verified): the confirmation is modal, nothing is ticked while it is open
Tick(n) == /\ confirm = {} /\ n \in view /\ n \notin shown
           /\ raw' = raw \cup {n} /\ picked' = picked \cup {n}
           /\ UNCHANGED <<srv, view, confirm, cp>>
Untick(n) == /\ confirm = {} /\ n \in shown
             /\ raw' = raw \ {n} /\ picked' = picked \ {n}
             /\ UNCHANGED <<srv, view, confirm, cp>>

\* Typing in the search field clears the raw set (line 970).
ClearByTyping == /\ confirm = {} /\ raw' = {} /\ picked' = {} /\ UNCHANGED <<srv, view, confirm, cp>>

\* Toolbar Delete: openDelete([...selected]) captures the names shown as ticked.
OpenDelete == /\ shown # {} /\ confirm = {}
              /\ confirm' = shown /\ cp' = picked /\ UNCHANGED <<srv, view, raw, picked>>
CancelDelete == /\ confirm # {} /\ confirm' = {} /\ UNCHANGED <<srv, view, raw, picked, cp>>

\* onAction: removeEntry per captured name; then refresh(); then setSelectedKeys(new Set()).
ConfirmDelete ==
  /\ confirm # {}
  /\ srv' = srv \ confirm /\ view' = srv \ confirm
  /\ raw' = raw /\ picked' = {} /\ confirm' = {} /\ UNCHANGED cp

Next ==
  \/ \E n \in Names : ServerAdd(n) \/ ServerRemove(n) \/ Tick(n) \/ Untick(n)
  \/ Refresh \/ ClearByTyping \/ OpenDelete \/ CancelDelete \/ ConfirmDelete

Spec == Init /\ [][Next]_vars

(* ------------------------------ Properties ----------------------------- *)

\* What the table shows ticked is what the person ticked.
ShownIsPicked == shown \subseteq picked

\* A bulk action only ever acts on rows the person ticked (no delete/move of a row they did not choose).
ConfirmOnlyPicked == confirm \subseteq cp

\* The raw state never holds names that are not on screen.
RawIsOnScreen == raw \subseteq view
=============================================================================
