---------------------------- MODULE fix3_resume_skips_held ----------------------------
(***************************************************************************)
(* Machine 3: MOVE of a collection on an object-store backend (R2 / S3),   *)
(* which cannot move atomically: copy every key, record a journal, remove  *)
(* the source keys, drop the journal.  A request can stop after any step   *)
(* (the store answers 'unavailable'); the client then retries.  Between    *)
(* the stop and the retry other clients may touch both trees.              *)
(*                                                                         *)
(* Code modeled                                                            *)
(*   packages/storage/src/object-store.ts                                  *)
(*     :155-175   the journal  ({urn:davloom:internal}move-to)             *)
(*     :597-724   transfer(): fresh path (:660-724) and resume path        *)
(*                (:628-659, gated by resumeMove in packages/laws/src/     *)
(*                transfer.bend:165)                                       *)
(*   packages/webdav/src/handler.ts:585-624 transfer(): on failure it      *)
(*     returns the storage failure and does NOT remove locks; on success   *)
(*     it calls locks.removeTree(source)                                   *)
(*   packages/storage/src/move-recovery.test.ts, fault-recovery.test.ts    *)
(*     (the tests that pin the retry; neither interleaves another client)  *)
(*                                                                         *)
(* One step = one driver call (copy/put/delete of one key) or one          *)
(* Property Store call.  Dead properties are not modeled.  Values are      *)
(* version numbers: 0 = no such key.                                       *)
(*                                                                         *)
(* Between requests a client may EDIT (PUT) or DELETE a file at the        *)
(* destination: after a stopped move the destination holds the whole tree  *)
(* and looks finished.  Constant ResumeSkipsHeld = TRUE is a candidate FIX *)
(* (resume copies only keys the destination does not hold).                *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Keys, Old, MaxFails, MaxEdits, ResumeSkipsHeld, NoJournalGuard

VARIABLES srcV, dstV, dstExists, journal, pc, todo, resumed, fails, edits, intent, done, nextV

vars == <<srcV, dstV, dstExists, journal, pc, todo, resumed, fails, edits, intent, done, nextV>>

Init ==
  \* the destination already exists and holds an unrelated file `Old`; Overwrite: T replaces it
  /\ srcV = [k \in Keys |-> IF k = Old THEN 0 ELSE 1]
  /\ dstV = [k \in Keys |-> IF k = Old THEN 1 ELSE 0] /\ dstExists = TRUE
  /\ journal = FALSE /\ pc = "idle" /\ todo = {} /\ resumed = FALSE
  /\ fails = 0 /\ edits = 0 /\ intent = [k \in Keys |-> IF k = Old THEN 0 ELSE 1] /\ done = FALSE /\ nextV = 2

\* MOVE /src -> /dst, Overwrite: T.  resumeMove(journal matches, destination is a folder)
StartMove ==
  /\ pc = "idle" /\ ~done /\ srcV # [k \in Keys |-> 0]
  /\ LET resume == (journal \/ NoJournalGuard) /\ dstExists
         sourceKeys == {k \in Keys : srcV[k] # 0}
     IN IF resume
          THEN /\ resumed' = TRUE /\ todo' = sourceKeys /\ pc' = "copy"
               /\ UNCHANGED <<dstV, dstExists, intent>>
          ELSE \* fresh: the replaced destination is removed first, then the tree is copied
               /\ resumed' = FALSE /\ todo' = sourceKeys /\ pc' = "copy"
               /\ dstV' = [k \in Keys |-> 0] /\ dstExists' = TRUE
               /\ intent' = [k \in Keys |-> srcV[k]]    \* Overwrite: T replaces whatever was there
  /\ UNCHANGED <<srcV, journal, fails, edits, done, nextV>>

\* driver.copy(key, target): one key
CopyKey ==
  /\ pc = "copy" /\ \E k \in todo :
       /\ dstV' = IF resumed /\ ResumeSkipsHeld /\ dstV[k] # 0 THEN dstV
                  ELSE [dstV EXCEPT ![k] = srcV[k]]
       /\ todo' = todo \ {k}
  /\ UNCHANGED <<srcV, dstExists, journal, pc, resumed, fails, edits, intent, done, nextV>>

\* properties.patch(journalPath(from), move-to) once every key is copied (:715-718); the resume
\* path keeps the existing record.
Journal ==
  /\ pc = "copy" /\ todo = {}
  /\ journal' = TRUE /\ pc' = "remove" /\ todo' = {k \in Keys : srcV[k] # 0}
  /\ UNCHANGED <<srcV, dstV, dstExists, resumed, fails, edits, intent, done, nextV>>

\* removeKeys(sourceKeys): the source keys go away, a failure leaves a subset (:720, :656)
RemoveSourceKey ==
  /\ pc = "remove" /\ \E k \in todo :
       /\ srcV' = [srcV EXCEPT ![k] = 0] /\ todo' = todo \ {k}
  /\ UNCHANGED <<dstV, dstExists, journal, pc, resumed, fails, edits, intent, done, nextV>>

Finish ==
  /\ pc = "remove" /\ todo = {}
  /\ journal' = FALSE /\ pc' = "idle" /\ done' = TRUE
  /\ UNCHANGED <<srcV, dstV, dstExists, todo, resumed, fails, edits, intent, nextV>>

\* The store answers 'unavailable' to one call: the request ends with 503, nothing is rolled back
\* (the rollback in the code is only for a refused name, :649-651, :706-710).  handler.ts keeps
\* the source's locks.
Fail ==
  /\ pc \in {"copy", "remove"} /\ fails < MaxFails
  /\ fails' = fails + 1 /\ pc' = "idle" /\ todo' = {}
  /\ UNCHANGED <<srcV, dstV, dstExists, journal, resumed, edits, intent, done, nextV>>

\* Another client, between requests, edits or deletes a file that it sees at the destination.
EditDst ==
  /\ pc = "idle" /\ edits < MaxEdits /\ \E k \in Keys : dstV[k] # 0
  /\ \E k \in Keys :
       /\ dstV[k] # 0
       /\ dstV' = [dstV EXCEPT ![k] = nextV] /\ intent' = [intent EXCEPT ![k] = nextV]
       /\ nextV' = nextV + 1 /\ edits' = edits + 1
  /\ UNCHANGED <<srcV, dstExists, journal, pc, todo, resumed, fails, done>>
DeleteDst ==
  /\ pc = "idle" /\ edits < MaxEdits
  /\ \E k \in Keys :
       /\ dstV[k] # 0
       /\ dstV' = [dstV EXCEPT ![k] = 0] /\ intent' = [intent EXCEPT ![k] = 0]
       /\ edits' = edits + 1
  /\ UNCHANGED <<srcV, dstExists, journal, pc, todo, resumed, fails, done, nextV>>

Next == StartMove \/ CopyKey \/ Journal \/ RemoveSourceKey \/ Finish \/ Fail \/ EditDst \/ DeleteDst

Spec == Init /\ [][Next]_vars

\* ------------------------------------------------------------------ properties
\* fault-recovery.test.ts: 'a failure part-way leaves entries in both places but never in neither'
NeverInNeither == \A k \in Keys : intent[k] # 0 => (srcV[k] # 0 \/ dstV[k] # 0)

\* PRD s5 'failure recovery for multi-object operations': when the retried MOVE has completed,
\* the destination holds exactly what clients last put there (edits kept, deletions kept).
EditsSurviveRetry == done => \A k \in Keys : (dstV[k] # 0 /\ intent[k] # 0) => dstV[k] = intent[k]
DeletesSurviveRetry == done => \A k \in Keys : intent[k] = 0 => dstV[k] = 0

\* a completed move leaves no source and no journal
CompletedMoveIsClean == done => (journal = FALSE /\ \A k \in Keys : srcV[k] = 0)
=============================================================================
