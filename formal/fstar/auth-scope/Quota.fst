(*
  Models the byte counter of a storage backend: packages/storage/src/durable-object.ts
    :261 `count`, :272 `countRows`, :279 `deleteTree`
    :464-485 `write` (an overwrite adds size - old size; a new file adds size)
    :540-620 `transfer` (copy: deleteTree(destination), then countRows(rows of the source, +1);
             move: deleteTree(destination), one row renamed, the counter untouched)
  as a list of files, each a path with its size in bytes (a folder holds no bytes).

  Proved, with the counter an integer (no JavaScript precision loss below 2^53 bytes, and a
  Durable Object holds at most 10^9):
    put_*       the counter after PUT is the bytes_of of the files: an overwritten file's old size is
                subtracted exactly once, a new file's size added once
    remove_*    DELETE subtracts exactly the bytes_of of the removed subtree
    copy_*      COPY over an existing destination subtracts the destination's subtree and adds the
                source's, both read before the tree changes
    move_*      MOVE subtracts only the replaced destination subtree; the moved bytes stay counted
  The counter is therefore always the bytes_of of the files (`counter_is_total`), never negative.
  What the code does not do is enforce a limit on used + incoming: the object refuses a write when
  SQLite is full (StorageFull -> 507), and `quota()` reports OBJECT_LIMIT_BYTES - databaseSize.
*)
module Quota

open FStar.List.Tot

type path = list string
type file = path & nat
type store = list file

let rec is_within (inner outer: path) : bool =
  match outer, inner with
  | [], _ -> true
  | o :: os, i :: is -> o = i && is_within is os
  | _, _ -> false

let rec bytes_of (s: store) : nat =
  match s with
  | [] -> 0
  | (_, n) :: t -> n + bytes_of t

let sub (s: store) (p: path) : store = filter (fun (q, _) -> is_within q p) s
let without (s: store) (p: path) : store = filter (fun (q, _) -> not (is_within q p)) s

let rec total_append (a b: store) : Lemma (bytes_of (a @ b) = bytes_of a + bytes_of b) =
  match a with
  | [] -> ()
  | _ :: t -> total_append t b

(* everything is in the subtree or out of it *)
let rec split_total (s: store) (p: path) : Lemma (bytes_of s = bytes_of (sub s p) + bytes_of (without s p)) =
  match s with
  | [] -> ()
  | _ :: t -> split_total t p

(* durable-object.ts deleteTree: the counter loses the subtree's bytes_of *)
let remove (s: store) (c: int) (p: path) : store & int =
  (without s p, c - bytes_of (sub s p))

let remove_keeps_total (s: store) (c: int) (p: path)
  : Lemma (requires c = bytes_of s) (ensures (let (s', c') = remove s c p in c' = bytes_of s')) =
  split_total s p

(* PUT: a new file, or an overwrite of the file at p, whose old size the code reads in the same
   transaction. The UNIQUE (parent, name) index keeps one row per path: `old` is that row's size. *)
let rec exact (s: store) (p: path) : nat =
  match s with
  | [] -> 0
  | (q, n) :: t -> (if q = p then n else 0) + exact t p

let rec drop_exact (s: store) (p: path) : store =
  match s with
  | [] -> []
  | (q, n) :: t -> if q = p then drop_exact t p else (q, n) :: drop_exact t p

let rec exact_split (s: store) (p: path) : Lemma (bytes_of s = exact s p + bytes_of (drop_exact s p)) =
  match s with
  | [] -> ()
  | _ :: t -> exact_split t p

let put (s: store) (c: int) (p: path) (size: nat) : store & int =
  ((p, size) :: drop_exact s p, c + (size - exact s p))

let put_keeps_total (s: store) (c: int) (p: path) (size: nat)
  : Lemma (requires c = bytes_of s) (ensures (let (s', c') = put s c p size in c' = bytes_of s')) =
  exact_split s p

(* COPY of the subtree at `from` to `to`: rows are read first, the destination's subtree is
   deleted, then the rows are inserted under `to`. The new rows' bytes_of is the source's bytes_of. *)
let rec drop (n: nat) (l: path) : path =
  if n = 0 then l else (match l with [] -> [] | _ :: t -> drop (n - 1) t)

let reroot (from_ to_: path) (f: file) : file =
  let (q, n) = f in (to_ @ drop (length from_) q, n)

let rec total_map_reroot (from_ to_: path) (s: store)
  : Lemma (bytes_of (map (reroot from_ to_) s) = bytes_of s) =
  match s with
  | [] -> ()
  | _ :: t -> total_map_reroot from_ to_ t

let copy (s: store) (c: int) (from_ to_: path) : store & int =
  let rows = sub s from_ in
  (without s to_ @ map (reroot from_ to_) rows,
   (c - bytes_of (sub s to_)) + bytes_of rows)

let copy_keeps_total (s: store) (c: int) (from_ to_: path)
  : Lemma (requires c = bytes_of s) (ensures (let (s', c') = copy s c from_ to_ in c' = bytes_of s')) =
  split_total s to_;
  total_append (without s to_) (map (reroot from_ to_) (sub s from_));
  total_map_reroot from_ to_ (sub s from_)

(* MOVE: the destination's subtree is deleted and the source's files take new paths; the moved
   bytes stay counted, so the counter only loses the replaced destination subtree. The proof needs
   no disjointness: the totals add up whatever the two paths are. (The code still refuses a move
   into itself, laws transfer.bend decide_copy, because the tree would not stay a tree.) *)
let move (s: store) (c: int) (from_ to_: path) : store & int =
  let rest = without s to_ in
  (without rest from_ @ map (reroot from_ to_) (sub rest from_), c - bytes_of (sub s to_))

let move_keeps_total (s: store) (c: int) (from_ to_: path)
  : Lemma (requires c = bytes_of s) (ensures (let (s', c') = move s c from_ to_ in c' = bytes_of s')) =
  let rest = without s to_ in
  split_total s to_;
  split_total rest from_;
  total_append (without rest from_) (map (reroot from_ to_) (sub rest from_));
  total_map_reroot from_ to_ (sub rest from_)

let counter_is_total (s: store) (c: int) : Lemma (requires c = bytes_of s) (ensures c >= 0) = ()
