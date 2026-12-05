\* MUTANT MJ_noresume: the resumeMove branch is removed: a retry replaces the destination that holds the only copy
\* base: ../MoveJournal.tla; expected: TLC reports NoLoss violated
---- MODULE MJ_noresume ------------------------------
(***************************************************************************)
(* The object-store adapter's MOVE of a collection and its recovery record *)
(* (the "journal").                                                        *)
(*                                                                         *)
(* Code modelled: packages/storage/src/object-store.ts                     *)
(*   - JOURNAL / journalPath / journalOf              (l. 143-158)         *)
(*   - transfer(): resume branch                      (l. 592-624)         *)
(*   - transfer(): normal branch, order replace -> copy -> journal ->       *)
(*       moveTree -> removeKeys -> drop journal       (l. 626-694, 706-722)*)
(*   - remove()  drops journalPath(path)              (l. 848)             *)
(*   - createCollection() drops journalPath(path)     (l. 832)             *)
(*   - resumeMove (packages/laws/src/transfer.bend l.165): resume iff the   *)
(*       journal of the SOURCE names this destination and the destination  *)
(*       is a collection.                                                  *)
(*                                                                         *)
(* A store call is one atomic step; the Worker/store may fail between any  *)
(* two steps (Crash).  A client may act between a crash and its retry.    *)
(*                                                                         *)
(* Abstracted away: key names, batching of delete (1000 keys), parallel     *)
(* copies, dead properties, the destination's parent, hidden objects,       *)
(* Overwrite: F (the retry always sends Overwrite: T, as clients do), the   *)
(* too-many limit, concurrent clients during a step.                        *)
(*                                                                         *)
(* Constants: Resume = the resume branch exists (TRUE in the code);         *)
(*            Fix = a proposed fix: whatever deletes/creates the            *)
(*                  destination also forgets journals that point at it.     *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Resume, Fix

Names == {"a", "b"}          \* files of the source at the start
Late  == "c"                 \* a file a client adds to the source later

VARIABLES
  srcOn, src,           \* the source collection exists; its files
  dstOn, dstOrig, dstForeign, dstGen,  \* dest collection; files that came from src; files a client put; incarnation
  journal, jgen,        \* the record at journalPath(src): "none" or "B"; the incarnation it was written for (ghost)
  pc, mode, todo, rm,   \* the running move: phase, branch, keys left to copy / to delete
  known, lost,          \* ghosts: every file that ever lived in src; those a client deleted on purpose
  staleResume, staleMerged, moves  \* ghosts: a resume ran into a different incarnation; and kept a client's foreign file; moves started (bound)

vars == <<srcOn, src, dstOn, dstOrig, dstForeign, dstGen, journal, jgen, pc, mode, todo, rm,
          known, lost, staleResume, staleMerged, moves>>

TypeOK ==
  /\ srcOn \in BOOLEAN /\ src \subseteq Names \cup {Late}
  /\ dstOn \in BOOLEAN /\ dstOrig \subseteq Names \cup {Late} /\ dstForeign \subseteq {"x"}
  /\ dstGen \in 0..8 /\ journal \in {"none", "B"} /\ jgen \in 0..8
  /\ pc \in {"idle", "copy", "removing"} /\ mode \in {"none", "normal", "resume"}

Init ==
  /\ srcOn = TRUE /\ src = Names
  /\ dstOn = FALSE /\ dstOrig = {} /\ dstForeign = {} /\ dstGen = 0
  /\ journal = "none" /\ jgen = 0
  /\ pc = "idle" /\ mode = "none" /\ todo = {} /\ rm = {}
  /\ known = Names /\ lost = {} /\ staleResume = FALSE /\ staleMerged = FALSE /\ moves = 0

(* ----- the adapter's MOVE src -> dst, Overwrite: T ----- *)

Start ==
  /\ pc = "idle" /\ srcOn /\ moves < 3
  /\ moves' = moves + 1
  /\ IF Resume /\ journal = "B" /\ dstOn
     THEN \* resumeMove(journal matches, dest is a collection): keep dst, copy the rest
          /\ mode' = "resume"
          /\ staleResume' = (staleResume \/ jgen /= dstGen)
          /\ UNCHANGED <<dstOn, dstOrig, dstForeign, dstGen, journal, jgen>>
     ELSE \* normal branch: a replaced destination is removed first (removeKeys(replacedKeys)),
          \* and the journal of the DESTINATION path is dropped (removeTree(journalPath(to)))
          /\ mode' = "normal"
          /\ dstOn' = TRUE /\ dstOrig' = {} /\ dstForeign' = {}
          /\ dstGen' = dstGen + 1
          /\ UNCHANGED <<journal, jgen, staleResume>>
  /\ pc' = "copy" /\ todo' = src /\ rm' = src
  /\ UNCHANGED <<srcOn, src, known, lost, staleMerged>>

CopyOne ==
  /\ pc = "copy" /\ todo # {}
  /\ \E n \in todo : /\ dstOrig' = dstOrig \cup {n} /\ todo' = todo \ {n}
  /\ UNCHANGED <<srcOn, src, dstOn, dstForeign, dstGen, journal, jgen, pc, mode, rm,
                 known, lost, staleResume, staleMerged, moves>>

\* All copies done: a normal move records its destination, then moves the properties;
\* both branches go on to remove the source's keys.
CopiesDone ==
  /\ pc = "copy" /\ todo = {}
  /\ pc' = "removing"
  /\ IF mode = "normal" THEN journal' = "B" /\ jgen' = dstGen
     ELSE UNCHANGED <<journal, jgen>>
  /\ UNCHANGED <<srcOn, src, dstOn, dstOrig, dstForeign, dstGen, mode, todo, rm,
                 known, lost, staleResume, staleMerged, moves>>

RemoveOne ==
  /\ pc = "removing" /\ rm # {}
  /\ \E n \in rm : /\ src' = src \ {n} /\ rm' = rm \ {n}
  /\ UNCHANGED <<srcOn, dstOn, dstOrig, dstForeign, dstGen, journal, jgen, pc, mode, todo,
                 known, lost, staleResume, staleMerged, moves>>

\* removeKeys done: the source collection is gone, the record is dropped.
Finish ==
  /\ pc = "removing" /\ rm = {}
  /\ srcOn' = FALSE /\ src' = {} /\ journal' = "none"
  /\ pc' = "idle" /\ mode' = "none"
  /\ staleMerged' = (staleMerged \/ (mode = "resume" /\ jgen /= dstGen /\ dstForeign /= {}))
  /\ UNCHANGED <<dstOn, dstOrig, dstForeign, dstGen, jgen, todo, rm, known, lost, staleResume, moves>>

\* A store or properties call fails: the request ends, whatever it did stays.
Crash ==
  /\ pc \in {"copy", "removing"}
  /\ pc' = "idle" /\ mode' = "none" /\ todo' = {} /\ rm' = {}
  /\ UNCHANGED <<srcOn, src, dstOn, dstOrig, dstForeign, dstGen, journal, jgen,
                 known, lost, staleResume, staleMerged, moves>>

(* ----- other clients, between requests ----- *)

\* DELETE dst.  Fix: forget the journals that point at the destination.
DeleteDst ==
  /\ pc = "idle" /\ dstOn
  /\ dstOn' = FALSE /\ dstOrig' = {} /\ dstForeign' = {}
  /\ lost' = lost \cup dstOrig
  /\ journal' = IF Fix THEN "none" ELSE journal
  /\ UNCHANGED <<srcOn, src, dstGen, jgen, pc, mode, todo, rm, known, staleResume, staleMerged, moves>>

MkcolDst ==
  /\ pc = "idle" /\ ~dstOn
  /\ dstOn' = TRUE /\ dstGen' = dstGen + 1
  /\ journal' = IF Fix THEN "none" ELSE journal
  /\ UNCHANGED <<srcOn, src, dstOrig, dstForeign, jgen, pc, mode, todo, rm, known, lost,
                 staleResume, staleMerged, moves>>

PutDstForeign ==
  /\ pc = "idle" /\ dstOn
  /\ dstForeign' = {"x"}
  /\ UNCHANGED <<srcOn, src, dstOn, dstOrig, dstGen, journal, jgen, pc, mode, todo, rm,
                 known, lost, staleResume, staleMerged, moves>>

PutSrcLate ==
  /\ pc = "idle" /\ srcOn /\ Late \notin src
  /\ src' = src \cup {Late} /\ known' = known \cup {Late}
  /\ UNCHANGED <<srcOn, dstOn, dstOrig, dstForeign, dstGen, journal, jgen, pc, mode, todo, rm,
                 lost, staleResume, staleMerged, moves>>

\* DELETE src: remove() drops journalPath(src).
RemoveSrc ==
  /\ pc = "idle" /\ srcOn
  /\ srcOn' = FALSE /\ src' = {} /\ journal' = "none"
  /\ lost' = lost \cup src
  /\ UNCHANGED <<dstOn, dstOrig, dstForeign, dstGen, jgen, pc, mode, todo, rm, known,
                 staleResume, staleMerged, moves>>

Next == Start \/ CopyOne \/ CopiesDone \/ RemoveOne \/ Finish \/ Crash
        \/ DeleteDst \/ MkcolDst \/ PutDstForeign \/ PutSrcLate \/ RemoveSrc

Spec == Init /\ [][Next]_vars

(* ----- properties ----- *)

\* "Never in neither": a file a client has not deleted on purpose is in the source or in the
\* destination, whatever stops the move and whatever the retry does.
NoLoss == known \ lost \subseteq src \cup dstOrig

\* A retry may resume only into the very collection the stopped move filled.  A destination that
\* a client deleted and made again is a different collection: Overwrite: T must replace it.
NoStaleResume == ~staleResume

\* Overwrite: T means REPLACE: when a move ends, a file that a client put in a destination it
\* made anew (after the stopped move) is not still there.
ReplaceMeansReplace == ~staleMerged

\* When the move is over and nothing is left of the source, the destination holds every file
\* that a client did not delete on purpose.
Converged == (pc = "idle" /\ ~srcOn) => (known \ lost \subseteq dstOrig)

\* Bound for TLC: client churn of the destination.
Bound == dstGen <= 4
=============================================================================
