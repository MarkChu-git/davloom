---------------------------- MODULE UploadQueue_ThreeWorkers ----------------------------
(***************************************************************************)
(* The Dashboard's upload queue.                                           *)
(*                                                                         *)
(* Code modeled                                                            *)
(*   apps/web/src/features/files/uploadStore.ts                            *)
(*     :48      module-level Store<Upload[]> (rows: uploading|done|failed)  *)
(*     :62-98   send(): readable? -> uploadFile -> replace(done|failed)     *)
(*     :100-134 startUploads(): rows added at once; batch queue; TWO        *)
(*              workers per call (:125-131); onSettled once after Promise.all*)
(*     :136-138 clearFinished(): keeps only rows still "uploading"          *)
(*   apps/web/src/features/api/dav.ts:405-423 uploadFile(): PUT with        *)
(*     If-None-Match:* first; on 412 withStepUp(PUT replace)                *)
(*   files/UploadPanel.tsx:62-111  Clear finished button, one row per file  *)
(*   files/FileExplorerPage.tsx:392-404 showUploadResult (onSettled)        *)
(*                                                                         *)
(* There is NO cancel and NO retry in the code (the task statement lists    *)
(* "cancelled"/"retry"; neither exists: a failed row can only be cleared    *)
(* and the file dropped again). A dropped folder is `isReadable` = false.   *)
(*                                                                         *)
(* Abstracted away: bytes/progress, file contents (a file is its id), the   *)
(* page that hosts the panel (the store is module-level, so it survives     *)
(* navigation), the 100 MB limit and folder-name check (both = `Pre`:      *)
(* rows that are born "failed").                                            *)
(*                                                                         *)
(* Assumptions for liveness: every HTTP request eventually gets an answer   *)
(* or an error (XMLHttpRequest has no timeout in the code), and the        *)
(* step-up dialog is eventually answered (STEPUP = "answers"; with "hangs"  *)
(* it models the StepUp.tla defect and liveness fails).                     *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS NAMES, PRE, STEPUP
\* NAMES = "distinct" | "collide" (all three files share one name);
\* PRE = "none" | "f2" (file 2 is born failed: too large / folder name);
\* STEPUP = "answers" | "hangs".

\* Two drops: files 1-3 are dropped together (one startUploads call, two
\* workers), file 4 in a second drop that may overlap the first.
Files == 1..4
Batches == {1, 2}
BatchOf == [f \in Files |-> IF f = 4 THEN 2 ELSE 1]
Names == {"a", "b", "c", "d"}
NameOf == [f \in Files |-> IF NAMES = "collide" THEN "a"
                            ELSE CASE f = 1 -> "a" [] f = 2 -> "b" [] f = 3 -> "c" [] f = 4 -> "d"]
Pre == IF PRE = "f2" THEN {2} ELSE {}

Workers == Batches \X {1, 2, 3}
FilesOf(b) == {f \in Files : BatchOf[f] = b}

VARIABLES started, q, cur, exited, phase, row, outcome, store, settled, took

vars == <<started, q, cur, exited, phase, row, outcome, store, settled, took>>

Phases == {"queued", "start", "create", "replace", "stepWait", "finished"}
Rows == {"absent", "uploading", "done", "failed"}

\* Files of a batch in drop order (a fixed order is enough: the queue is FIFO).
SeqOf(S) == CHOOSE s \in [1..Cardinality(S) -> S] : \A i, j \in 1..Cardinality(S) : i # j => s[i] # s[j]

TypeOK ==
  /\ started \in [Batches -> BOOLEAN]
  /\ cur \in [Workers -> Files \cup {0}]
  /\ exited \in [Workers -> BOOLEAN]
  /\ phase \in [Files -> Phases] /\ row \in [Files -> Rows]
  /\ outcome \in [Files -> {"none", "done", "failed"}]
  /\ store \in [Names -> Files \cup {0}]
  /\ settled \in [Batches -> 0..2] /\ took \in [Files -> 0..2]

Init ==
  /\ started = [b \in Batches |-> FALSE] /\ q = [b \in Batches |-> <<>>]
  /\ cur = [w \in Workers |-> 0] /\ exited = [w \in Workers |-> FALSE]
  /\ phase = [f \in Files |-> "queued"] /\ row = [f \in Files |-> "absent"]
  /\ outcome = [f \in Files |-> "none"] /\ store = [n \in Names |-> 0]
  /\ settled = [b \in Batches |-> 0] /\ took = [f \in Files |-> 0]

\* startUploads(): rows are created at once ("failed" when a precheck refuses),
\* the batch queue is filled (uploadStore.ts:99-129).
StartBatch(b) ==
  /\ ~started[b]
  /\ started' = [started EXCEPT ![b] = TRUE]
  /\ q' = [q EXCEPT ![b] = SeqOf(FilesOf(b))]
  /\ row' = [f \in Files |-> IF BatchOf[f] = b THEN (IF f \in Pre THEN "failed" ELSE "uploading") ELSE row[f]]
  /\ UNCHANGED <<cur, exited, phase, outcome, store, settled, took>>

\* worker(): `for (next = queue.shift(); next !== undefined; next = queue.shift())`
Take(w) ==
  LET b == w[1] IN
  /\ started[b] /\ ~exited[w] /\ cur[w] = 0
  /\ IF q[b] = <<>>
       THEN /\ exited' = [exited EXCEPT ![w] = TRUE]
            /\ UNCHANGED <<q, cur, phase, took>>
       ELSE /\ cur' = [cur EXCEPT ![w] = Head(q[b])]
            /\ q' = [q EXCEPT ![b] = Tail(q[b])]
            /\ phase' = [phase EXCEPT ![Head(q[b])] = "start"]
            /\ took' = [took EXCEPT ![Head(q[b])] = @ + 1]
            /\ UNCHANGED exited
  /\ UNCHANGED <<started, row, outcome, store, settled>>

\* send() ends: outcomes.set(id, ...) and replace(row) -- a no-op when the row is gone.
Finish(w, f, result) ==
  /\ outcome' = [outcome EXCEPT ![f] = result]
  /\ phase' = [phase EXCEPT ![f] = "finished"]
  /\ cur' = [cur EXCEPT ![w] = 0]
  /\ row' = [row EXCEPT ![f] = IF row[f] = "absent" THEN "absent" ELSE result]

\* send(): `upload.state === "failed"` returns at once; else the readability probe.
Start(w) ==
  LET f == cur[w] IN
  /\ f # 0 /\ phase[f] = "start"
  /\ \/ /\ f \in Pre
        /\ outcome' = [outcome EXCEPT ![f] = "failed"]
        /\ phase' = [phase EXCEPT ![f] = "finished"]
        /\ cur' = [cur EXCEPT ![w] = 0] /\ UNCHANGED row     \* row is already failed
     \/ /\ f \notin Pre
        /\ \/ Finish(w, f, "failed")                             \* unreadable (a folder)
           \/ /\ phase' = [phase EXCEPT ![f] = "create"]
              /\ UNCHANGED <<outcome, cur, row>>
  /\ UNCHANGED <<started, q, exited, store, settled, took>>

\* putFile(.., createOnly = true): atomic at the server; the answer may be lost.
Create(w) ==
  LET f == cur[w] IN
  /\ f # 0 /\ phase[f] = "create"
  /\ \/ Finish(w, f, "failed") /\ UNCHANGED store                       \* network error, nothing arrived
     \/ /\ store[NameOf[f]] = 0
        /\ store' = [store EXCEPT ![NameOf[f]] = f]
        /\ \/ Finish(w, f, "done")
           \/ Finish(w, f, "failed")                                    \* applied, response lost
     \/ /\ store[NameOf[f]] # 0                                    \* 412: it exists
        /\ phase' = [phase EXCEPT ![f] = "replace"]
        /\ UNCHANGED <<store, outcome, cur, row>>
  /\ UNCHANGED <<started, q, exited, settled, took>>

\* withStepUp(() => putFile(.., createOnly = false)).
Replace(w) ==
  LET f == cur[w] IN
  /\ f # 0 /\ phase[f] = "replace"
  /\ \/ Finish(w, f, "failed") /\ UNCHANGED store
     \/ /\ store' = [store EXCEPT ![NameOf[f]] = f]                    \* session verified lately
        /\ \/ Finish(w, f, "done") \/ Finish(w, f, "failed")
     \/ /\ phase' = [phase EXCEPT ![f] = "stepWait"]                    \* 403 verification_required
        /\ UNCHANGED <<store, outcome, cur, row>>
  /\ UNCHANGED <<started, q, exited, settled, took>>

\* The step-up dialog answers (StepUp.tla): verified -> the PUT runs once more.
StepAnswer(w) ==
  LET f == cur[w] IN
  /\ STEPUP = "answers"
  /\ f # 0 /\ phase[f] = "stepWait"
  /\ \/ Finish(w, f, "failed") /\ UNCHANGED store                       \* cancelled
     \/ /\ store' = [store EXCEPT ![NameOf[f]] = f]
        /\ \/ Finish(w, f, "done") \/ Finish(w, f, "failed")
  /\ UNCHANGED <<started, q, exited, settled, took>>

\* Promise.all([worker(), worker()]).then(onSettled): once, after both ended.
Settle(b) ==
  /\ started[b] /\ settled[b] = 0
  /\ \A i \in 1..2 : exited[<<b, i>>]
  /\ settled' = [settled EXCEPT ![b] = 1]
  /\ UNCHANGED <<started, q, cur, exited, phase, row, outcome, store, took>>

\* clearFinished(): uploadStore.setState(rows.filter(state === "uploading")).
ClearFinished ==
  /\ \E f \in Files : row[f] \in {"done", "failed"}
  /\ row' = [f \in Files |-> IF row[f] = "uploading" THEN "uploading" ELSE "absent"]
  /\ UNCHANGED <<started, q, cur, exited, phase, outcome, store, settled, took>>

Next ==
  \/ \E b \in Batches : StartBatch(b) \/ Settle(b)
  \/ \E w \in Workers : Take(w) \/ Start(w) \/ Create(w) \/ Replace(w) \/ StepAnswer(w)
  \/ ClearFinished

\* Everything but StartBatch / ClearFinished (the person's choices) is fair: a
\* started batch, a taken file and a sent request make progress.
Fairness ==
  /\ \A w \in Workers : WF_vars(Take(w)) /\ WF_vars(Start(w)) /\ WF_vars(Create(w))
                       /\ WF_vars(Replace(w)) /\ WF_vars(StepAnswer(w))
  /\ \A b \in Batches : WF_vars(Settle(b)) /\ WF_vars(StartBatch(b))

Spec == Init /\ [][Next]_vars /\ Fairness

(* ------------------------------ Properties ----------------------------- *)

\* Clear finished never makes a running upload invisible: a file between its
\* first and last step always has a row, and that row is not done/failed.
UploadingHasRow ==
  \A f \in Files : (phase[f] \in {"start", "create", "replace", "stepWait"} /\ f \notin Pre)
                    => row[f] = "uploading"

\* A done row means the worker finished that file successfully.
DoneRowMeansDone == \A f \in Files : row[f] = "done" => outcome[f] = "done"

\* A file is handed to a worker at most once (queue.shift()).
TakenAtMostOnce == \A f \in Files : took[f] <= 1

\* onSettled runs at most once per batch ...
NoDoubleSettle == \A b \in Batches : settled[b] <= 1

\* ... and when it runs every file of the batch has an outcome to report.
SettledReportsAll ==
  \A b \in Batches : settled[b] = 1 => \A f \in FilesOf(b) : outcome[f] # "none"

\* At most two files of one drop are in flight at once.
AtMostTwoInFlight ==
  \A b \in Batches :
    Cardinality({f \in FilesOf(b) : phase[f] \in {"start", "create", "replace", "stepWait"}}) <= 2

\* Lost update: two files of the same run are both reported "done" under one
\* name, although the second PUT replaced the first. Holds when names differ.
NoSilentOverwrite ==
  \A f, g \in Files : (f # g /\ NameOf[f] = NameOf[g]) => ~(outcome[f] = "done" /\ outcome[g] = "done")

\* Liveness: every row that is uploading ends done or failed (or is cleared);
\* every started batch settles.
RowsSettle == \A f \in Files : (row[f] = "uploading") ~> (row[f] # "uploading")
BatchesSettle == \A b \in Batches : started[b] ~> (settled[b] = 1)
=============================================================================
