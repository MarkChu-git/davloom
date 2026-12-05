\* MUTANT DW_splitcommit_noguard: the pending row is deleted after the commit AND the sweep lacks NOT IN entries
\* base: ../DoWrite.tla; expected: TLC reports EntryHasChunks violated
---- MODULE DW_splitcommit_noguard --------------------------------
(***************************************************************************)
(* The Durable Object adapter's streaming write: fresh content id, rows in *)
(* `pending` and `chunks`, one commit transaction, and the recovery that   *)
(* the constructor runs.  Plus the concurrent remove, restart and a reader *)
(* that pulls chunk after chunk.                                           *)
(*                                                                         *)
(* Code modelled: packages/storage/src/durable-object.ts                   *)
(*   - constructor: sweep of `pending` chunks                 (l. 114-126) *)
(*   - nextContent() / meta "content": a counter              (l. 163-173) *)
(*   - write(): first decide, content id + pending row in one transaction *)
(*       (l. 360-374), chunk inserts outside any transaction (l. 385-415),*)
(*       discard() on failure (l. 376-379, 436), final transaction:       *)
(*       decide again, drop old chunks, point the entry at the new        *)
(*       content, delete the pending row (l. 418-436)                      *)
(*   - remove() -> deleteTree()                               (l. 266-276, 497-510)*)
(*   - read(): lazy pull of (content, position) chunks, errors when a     *)
(*       chunk is gone                                        (l. 322-358) *)
(*                                                                         *)
(* One file path P.  A content has two chunk positions (0, 1) written one *)
(* after the other.  Abstracted: sizes, the totals row, parent rows,       *)
(* properties, StorageFull, ifAbsent.                                      *)
(*                                                                         *)
(* Constants (mutation switches; the real code is TRUE/TRUE/FALSE/TRUE):   *)
(*   Sweep       the constructor deletes the chunks of pending contents    *)
(*   SweepGuard  ... only those that no entry references (NOT IN entries)  *)
(*   SplitCommit the commit deletes the pending row in a SEPARATE step     *)
(*   FreshIds    content ids come from a counter that never goes back      *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Sweep, SweepGuard, SplitCommit, FreshIds, Writers, MaxContent

NONE == 0
Pos == {0, 1}

VARIABLES
  entry,         \* content id of the file at P, or NONE
  chunks,        \* set of <<content, position, stamp>>; stamp = the writer that inserted it (ghost)
  pending,       \* set of content ids
  counter,       \* meta "content"
  wphase,        \* per writer: "idle" | "begun" | "chunk1" | "full" | "committed" | "unpended"
  wcontent,      \* per writer: its content id
  acked,         \* writers whose write answered ok (ghost)
  rphase, rcontent, rpos, rstamps, rfailed   \* the reader

vars == <<entry, chunks, pending, counter, wphase, wcontent, acked, rphase, rcontent, rpos, rstamps, rfailed>>

Init ==
  /\ entry = NONE /\ chunks = {} /\ pending = {} /\ counter = 0
  /\ wphase = [w \in Writers |-> "idle"] /\ wcontent = [w \in Writers |-> NONE]
  /\ acked = {}
  /\ rphase = "idle" /\ rcontent = NONE /\ rpos = 0 /\ rstamps = {} /\ rfailed = FALSE

Contents == 1..MaxContent

(* Fresh id: the counter.  Mutant: the smallest id that no entry, chunk or pending row uses. *)
Unused(c) == c \notin pending /\ entry # c /\ \A k \in chunks : k[1] # c
NewId ==
  IF FreshIds THEN counter + 1
  ELSE CHOOSE c \in Contents : Unused(c)
CanBegin == IF FreshIds THEN counter < MaxContent ELSE \E c \in Contents : Unused(c)

\* nextContent() + INSERT INTO pending, one transaction.
Begin(w) ==
  /\ wphase[w] = "idle" /\ CanBegin
  /\ LET id == NewId IN
       /\ wcontent' = [wcontent EXCEPT ![w] = id]
       /\ pending' = pending \cup {id}
       /\ counter' = IF FreshIds THEN id ELSE counter
  /\ wphase' = [wphase EXCEPT ![w] = "begun"]
  /\ UNCHANGED <<entry, chunks, acked, rphase, rcontent, rpos, rstamps, rfailed>>

\* INSERT INTO chunks: one auto-committed statement per chunk.
Chunk0(w) ==
  /\ wphase[w] = "begun"
  /\ chunks' = chunks \cup {<<wcontent[w], 0, w>>}
  /\ wphase' = [wphase EXCEPT ![w] = "chunk1"]
  /\ UNCHANGED <<entry, pending, counter, wcontent, acked, rphase, rcontent, rpos, rstamps, rfailed>>

Chunk1(w) ==
  /\ wphase[w] = "chunk1"
  /\ chunks' = chunks \cup {<<wcontent[w], 1, w>>}
  /\ wphase' = [wphase EXCEPT ![w] = "full"]
  /\ UNCHANGED <<entry, pending, counter, wcontent, acked, rphase, rcontent, rpos, rstamps, rfailed>>

\* The final transaction: drop the old content's chunks, point the entry at the new content,
\* delete the pending row (unless the commit is split, as a mutant).
Commit(w) ==
  /\ wphase[w] = "full"
  /\ chunks' = {k \in chunks : k[1] # entry}
  /\ entry' = wcontent[w]
  /\ pending' = IF SplitCommit THEN pending ELSE pending \ {wcontent[w]}
  /\ wphase' = [wphase EXCEPT ![w] = IF SplitCommit THEN "committed" ELSE "unpended"]
  /\ acked' = acked \cup {w}
  /\ UNCHANGED <<counter, wcontent, rphase, rcontent, rpos, rstamps, rfailed>>

\* Mutant only: the pending row goes in a second step.
Unpend(w) ==
  /\ SplitCommit /\ wphase[w] = "committed"
  /\ pending' = pending \ {wcontent[w]}
  /\ wphase' = [wphase EXCEPT ![w] = "unpended"]
  /\ UNCHANGED <<entry, chunks, counter, wcontent, acked, rphase, rcontent, rpos, rstamps, rfailed>>

\* The write fails after it began (a body that fails, a decide that now refuses): discard().
Discard(w) ==
  /\ wphase[w] \in {"begun", "chunk1", "full"}
  /\ chunks' = {k \in chunks : k[1] # wcontent[w]}
  /\ pending' = pending \ {wcontent[w]}
  /\ wphase' = [wphase EXCEPT ![w] = "unpended"]
  /\ UNCHANGED <<entry, counter, wcontent, acked, rphase, rcontent, rpos, rstamps, rfailed>>

\* A writer that is over frees its slot (so a client can write again; bounded by MaxContent).
Done(w) ==
  /\ wphase[w] = "unpended"
  /\ wphase' = [wphase EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<entry, chunks, pending, counter, wcontent, acked, rphase, rcontent, rpos, rstamps, rfailed>>

\* DELETE of the file: deleteTree() removes the entry and its chunks.
Remove ==
  /\ entry # NONE
  /\ chunks' = {k \in chunks : k[1] # entry}
  /\ entry' = NONE
  /\ UNCHANGED <<pending, counter, wphase, wcontent, acked, rphase, rcontent, rpos, rstamps, rfailed>>

\* The object stops (eviction, deploy) and starts again: every request in flight dies, then the
\* constructor sweeps what a write left behind.
Restart ==
  /\ wphase' = [w \in Writers |-> IF wphase[w] \in {"begun", "chunk1", "full", "committed"} THEN "idle" ELSE wphase[w]]
  /\ chunks' = IF Sweep
                 THEN {k \in chunks : ~(k[1] \in pending /\ (SweepGuard => k[1] # entry))}
                 ELSE chunks
  /\ pending' = {}
  /\ rphase' = IF rphase = "reading" THEN "idle" ELSE rphase
  /\ UNCHANGED <<entry, counter, wcontent, acked, rcontent, rpos, rstamps, rfailed>>

(* The reader: read() captures the row's content, then pulls position by position. *)
ReadStart ==
  /\ rphase = "idle" /\ entry # NONE
  /\ rphase' = "reading" /\ rcontent' = entry /\ rpos' = 0 /\ rstamps' = {} /\ rfailed' = FALSE
  /\ UNCHANGED <<entry, chunks, pending, counter, wphase, wcontent, acked>>

ReadPull ==
  /\ rphase = "reading"
  /\ IF \E k \in chunks : k[1] = rcontent /\ k[2] = rpos
     THEN LET k == CHOOSE k \in chunks : k[1] = rcontent /\ k[2] = rpos IN
            /\ rstamps' = rstamps \cup {k[3]}
            /\ rpos' = rpos + 1
            /\ rphase' = IF rpos + 1 = 2 THEN "done" ELSE "reading"
            /\ UNCHANGED rfailed
     ELSE \* the file was replaced or removed while it was read: error, not a short body
          /\ rfailed' = TRUE /\ rphase' = "done" /\ UNCHANGED <<rstamps, rpos>>
  /\ UNCHANGED <<entry, chunks, pending, counter, wphase, wcontent, acked, rcontent>>

ReadEnd ==
  /\ rphase = "done" /\ rphase' = "idle"
  /\ UNCHANGED <<entry, chunks, pending, counter, wphase, wcontent, acked, rcontent, rpos, rstamps, rfailed>>

Next == \/ \E w \in Writers : Begin(w) \/ Chunk0(w) \/ Chunk1(w) \/ Commit(w) \/ Unpend(w)
                              \/ Discard(w) \/ Done(w)
        \/ Remove \/ Restart \/ ReadStart \/ ReadPull \/ ReadEnd

Spec == Init /\ [][Next]_vars

(* ----- properties ----- *)

Complete(c) == \A p \in Pos : \E k \in chunks : k[1] = c /\ k[2] = p

\* The file at P always has all its chunks.
EntryHasChunks == entry # NONE => Complete(entry)

\* After the object has started again and no write is in flight, no chunk row is orphaned.
NoLeak == (pending = {} /\ \A w \in Writers : wphase[w] \in {"idle", "unpended"})
            => \A k \in chunks : k[1] = entry

\* A body that was read to its end is whole (both chunks) and came from one write; no byte of
\* another write is mixed in.  A body that cannot be whole ends in an error instead.
ReadIsWhole == (rphase = "done" /\ ~rfailed) => (rpos = 2 /\ Cardinality(rstamps) = 1)
=============================================================================
