(* Models, in F*, the arithmetic of a move of a collection in an object store and of its journal:
     packages/storage/src/object-store.ts  transfer (l.599-730): the key rewrite
       `${targetMarker}${key.slice(sourceMarker.length)}` (l.644, l.686), the fresh move (l.660-722)
       and the resume of a stopped move (l.628-658), with the journal written at l.717 and dropped
       at l.722 / l.656. `resumeMove` (packages/laws) decides when the resume runs.

   The TLA+ model (formal/storage/MoveJournal.tla) covers concurrent edits. This file covers what a
   single request does to the keys, as a pure function of the recorded state, at every point where
   the process can stop.

   A tree under a marker is a map from the key's suffix (the part after the marker) to a content id.
   `src` is the source tree, `dst` the destination tree, `psrc` and `pdst` the dead properties kept
   for them in the Property Store, `jr` whether the journal record names this destination.

   Proved:
     1. rewrite_inverse / rewrite_injective: the rewrite maps the source key sm ++ s to tm ++ s, so two
        source keys never meet at one destination key, and `held`/`added` can tell new keys from old.
     2. fresh_move: from any destination and any old destination properties, a move with
        Overwrite: T ends in the same state: source gone, destination equal to the source, the
        properties moved, no record. It is the pure result `final0`.
     3. resume_from_crash: stopped after the record is written (S3), at any point of the removal of
        the source keys (an arbitrary subset removed) and before or after the properties moved,
        `resume` ends in `final0` too: a stopped move and its retry equal the move that was not
        stopped.
     4. resume_idempotent: running the body of `resume` again on its own result changes nothing, so a
        second crash and a second retry are as good as the first.
     5. resume_rollback: a resume that is refused part-way (`name-refused`) and removes `added`
        leaves the destination as it was, when every key it held holds the source's content.

   Not modelled: concurrent edits (TLA+), a store that fails a call part-way, batches of delete as
   anything other than an arbitrary subset.

   Run: fstar.exe MoveJournal.fst *)
module MoveJournal

open FStar.List.Tot

type chars = list int

(* ---- 1. the key rewrite --------------------------------------------------------------------- *)

let rec drop_n (n: nat) (l: chars) : Tot chars (decreases n) =
  if n = 0 then l else (match l with | [] -> [] | _ :: t -> drop_n (n - 1) t)

(* `${targetMarker}${key.slice(sourceMarker.length)}` *)
let rewrite (sm tm key: chars) : chars = tm @ drop_n (length sm) key

let rec drop_append (a b: chars) : Lemma (drop_n (length a) (a @ b) == b) =
  match a with
  | [] -> ()
  | _ :: xs -> drop_append xs b

let rewrite_inverse (sm tm s: chars) : Lemma
  (ensures rewrite sm tm (sm @ s) == tm @ s /\ rewrite tm sm (tm @ s) == sm @ s) =
  drop_append sm s;
  drop_append tm s

let rec append_cancel (p a b: chars) : Lemma
  (requires p @ a == p @ b) (ensures a == b) =
  match p with
  | [] -> ()
  | _ :: xs -> append_cancel xs a b

let rewrite_injective (sm tm s1 s2: chars) : Lemma
  (requires tm @ s1 == tm @ s2) (ensures s1 == s2) =
  append_cancel tm s1 s2

(* ---- 2. stores and the steps ---------------------------------------------------------------- *)

type store = chars -> option nat

let none : store = fun _ -> None

(* copy everything of `src` over `dst`: what the copy loop does to the destination's keys *)
let copy_all (src dst: store) : store =
  fun s -> match src s with | Some v -> Some v | None -> dst s

(* a copy loop that stopped after the keys in `c` *)
let copy_some (src dst: store) (c: chars -> bool) : store =
  fun s -> if c s then copy_all src dst s else dst s

(* `removeKeys` that stopped after the keys in `r` *)
let remove_some (src: store) (r: chars -> bool) : store =
  fun s -> if r s then None else src s

(* `properties.moveTree`: rows that land on a property the destination has replace it *)
let merge (psrc pdst: store) : store = copy_all psrc pdst

noeq type state = { src: store; dst: store; psrc: store; pdst: store; jr: bool }

let eq_store (a b: store) : prop = forall (s: chars). a s == b s
let eq_state (a b: state) : prop =
  eq_store a.src b.src /\ eq_store a.dst b.dst /\ eq_store a.psrc b.psrc /\ eq_store a.pdst b.pdst
  /\ a.jr == b.jr

(* the fresh move, with Overwrite: T over any destination *)
let fresh_move (st: state) : state =
  (* removeKeys(replacedKeys); properties.removeTree(to); the copy loop; the record; moveTree;
     removeKeys(sourceKeys); removeTree(record) *)
  let dst = copy_all st.src none in
  let pdst = merge st.psrc none in
  { src = none; dst = dst; psrc = none; pdst = pdst; jr = false }

(* what a move that was not stopped leaves *)
let final0 (st0: state) : state =
  { src = none; dst = st0.src; psrc = none; pdst = st0.psrc; jr = false }

let fresh_move_is_final (st: state) : Lemma (eq_state (fresh_move st) (final0 st)) = ()

(* ---- 3. the resume --------------------------------------------------------------------------- *)

(* the body of the resume (l.639-656): copy what is left of the source over the destination, move the
   properties, remove the source keys and the record *)
let resume_body (st: state) : state =
  { src = none; dst = copy_all st.src st.dst; psrc = none; pdst = merge st.psrc st.pdst; jr = false }

(* a retry: with the record present the move resumes, otherwise it is the fresh move *)
let retry (st: state) : state = if st.jr then resume_body st else fresh_move st

(* A move of `st0` that stopped after the record was written: some subset `r` of the source keys is
   removed, and the properties moved or not. *)
let crashed (st0: state) (r: chars -> bool) (moved: bool) : state =
  { src = remove_some st0.src r;
    dst = copy_all st0.src none;
    psrc = (if moved then none else st0.psrc);
    pdst = (if moved then merge st0.psrc none else none);
    jr = true }

let resume_from_crash (st0: state) (r: chars -> bool) (moved: bool) : Lemma
  (eq_state (retry (crashed st0 r moved)) (final0 st0)) = ()

(* a move that stopped before the record: the source is whole, the destination is anything *)
let crashed_early (st0: state) (partial_dst partial_pdst: store) : state =
  { src = st0.src; dst = partial_dst; psrc = st0.psrc; pdst = partial_pdst; jr = false }

let retry_early (st0: state) (d pd: store) : Lemma
  (eq_state (retry (crashed_early st0 d pd)) (final0 st0)) = ()

(* a second stop and a second retry change nothing *)
let resume_idempotent (st: state) : Lemma
  (eq_state (resume_body (resume_body st)) (resume_body st)) = ()

(* and the retry of a finished move has no record to resume: the source is gone *)
let finished_has_no_source (st0: state) : Lemma
  (forall (s: chars). (final0 st0).src s == None) = ()

(* ---- 4. refusal part-way through a resume ------------------------------------------------------ *)

(* Where the source still holds a key that the destination holds, they hold the same content (the
   stopped move copied it). Keys whose source was already removed stay in the destination. A resume
   copies the keys in `c` and the store refuses one; `added` is every copied key that the
   destination did not hold, which the request removes again. *)
let added (src d0: store) (c: chars -> bool) : chars -> bool =
  fun s -> c s && Some? (src s) && None? (d0 s)

let resume_rollback (src d0: store) (c: chars -> bool) : Lemma
  (requires forall (s: chars). Some? (src s) /\ Some? (d0 s) ==> d0 s == src s)
  (ensures eq_store (remove_some (copy_some src d0 c) (added src d0 c)) d0) =
  ()
