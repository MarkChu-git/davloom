(*
  Models packages/core/src/storage.ts:176 `isWithin`, packages/core/src/scope.ts:35-39 `relationOf`
  and :48-58 `scopeStorage` (the listing filter): a path is a list of names, a scope is a list of
  roots (`None` is a key without a scope).

  Proved:
    within_trans, within_antisym  isWithin is a partial order on paths
    outside_children    every child of an Outside folder is Outside, so a listing of an Outside
                        folder is empty after the filter even if authorize had let it through
    inside_children     every child of an Inside folder is Inside
    above_names_known   a kept Above entry names only what a root already names
    root_parent_not_outside   the parent of a root is never Outside: a key can walk to its roots
    relation_monotone   adding a root never lowers a path's relation
  Mount resolution (core/mounts.ts:60 `locate`) is a lookup of the first name in a Map, so there is
  no prefix to choose between: a path belongs to the Mount named by its first name, or to none.
*)
module Scope

open FStar.List.Tot

type name = string
type path = list name

(* storage.ts:176  inner.length >= outer.length && outer.every((n, i) => inner[i] === n) *)
let rec is_within (inner outer: path) : bool =
  match outer, inner with
  | [], _ -> true
  | o :: os, i :: is -> o = i && is_within is os
  | _, _ -> false

let rec within_refl (p: path) : Lemma (is_within p p) =
  match p with
  | [] -> ()
  | _ :: t -> within_refl t

let rec within_trans (a b c: path)
  : Lemma (requires is_within a b /\ is_within b c) (ensures is_within a c) (decreases c) =
  match a, b, c with
  | _, _, [] -> ()
  | _ :: at, _ :: bt, _ :: ct -> within_trans at bt ct
  | _ -> ()

let rec within_antisym (a b: path)
  : Lemma (requires is_within a b /\ is_within b a) (ensures a == b) (decreases a) =
  match a, b with
  | [], [] -> ()
  | _ :: at, _ :: bt -> within_antisym at bt
  | _ -> ()

(* A child lies under its parent. *)
let rec child_within (p: path) (n: name) : Lemma (is_within (p @ [n]) p) =
  match p with
  | [] -> ()
  | _ :: t -> child_within t n

(* If a child lies under r, then so does its parent, or r is the child itself (so r lies under the parent). *)
let rec snoc_within (p: path) (n: name) (r: path)
  : Lemma (requires is_within (p @ [n]) r) (ensures is_within p r \/ is_within r p) (decreases r) =
  match p, r with
  | _, [] -> ()
  | [], _ :: rt -> (match rt with | [] -> () | _ -> ())
  | _ :: pt, _ :: rt -> snoc_within pt n rt

(* scope.ts: relation of a path to a key's scope *)
type relation =
  | Inside
  | Above
  | Outside

(* scope.some((root) => isWithin(path, root)), and the same with the two swapped *)
let rec inside_any (p: path) (rs: list path) : bool =
  match rs with
  | [] -> false
  | r :: t -> is_within p r || inside_any p t

let rec above_any (p: path) (rs: list path) : bool =
  match rs with
  | [] -> false
  | r :: t -> is_within r p || above_any p t

(* scope.ts:35-39 *)
let relation_of (p: path) (roots: option (list path)) : relation =
  match roots with
  | None -> Inside
  | Some rs ->
    if inside_any p rs then Inside
    else if above_any p rs then Above
    else Outside


(* The root list lemmas below are by induction on the list, with no quantifiers. *)

(* A path under some root: a child under a root is the parent under it, or a root under the parent. *)
let rec ex_within_snoc (p: path) (n: name) (rs: list path)
  : Lemma (requires inside_any (p @ [n]) rs)
          (ensures inside_any p rs \/ above_any p rs) =
  match rs with
  | [] -> ()
  | r :: t ->
    if is_within (p @ [n]) r then snoc_within p n r else ex_within_snoc p n t

let rec ex_under_snoc (p: path) (n: name) (rs: list path)
  : Lemma (requires above_any (p @ [n]) rs)
          (ensures above_any p rs) =
  match rs with
  | [] -> ()
  | r :: t ->
    if is_within r (p @ [n]) then (child_within p n; within_trans r (p @ [n]) p)
    else ex_under_snoc p n t

let rec ex_within_child (p: path) (n: name) (rs: list path)
  : Lemma (requires inside_any p rs)
          (ensures inside_any (p @ [n]) rs) =
  match rs with
  | [] -> ()
  | r :: t ->
    if is_within p r then (child_within p n; within_trans (p @ [n]) p r)
    else ex_within_child p n t

let outside_children (p: path) (n: name) (rs: list path)
  : Lemma (requires relation_of p (Some rs) = Outside)
          (ensures relation_of (p @ [n]) (Some rs) = Outside) =
  assert (not (inside_any p rs));
  assert (not (above_any p rs));
  (if inside_any (p @ [n]) rs then ex_within_snoc p n rs);
  (if above_any (p @ [n]) rs then ex_under_snoc p n rs)

let inside_children (p: path) (n: name) (rs: list path)
  : Lemma (requires relation_of p (Some rs) = Inside)
          (ensures relation_of (p @ [n]) (Some rs) = Inside) =
  ex_within_child p n rs

(* scopeStorage.list keeps entries whose relation is not Outside. A kept Above entry is a prefix
   of a root, so each of its names already occurs in that root: the listing teaches the key no
   name it does not know from its own roots. *)
let rec prefix_names (r e: path)
  : Lemma (requires is_within r e) (ensures forall (x: name). memP x e ==> memP x r) (decreases e) =
  match e, r with
  | [], _ -> ()
  | _ :: et, _ :: rt -> prefix_names rt et
  | _ -> ()

let rec above_names_known (e: path) (rs: list path)
  : Lemma (requires above_any e rs)
          (ensures exists (r: path). memP r rs /\ (forall (x: name). memP x e ==> memP x r)) =
  match rs with
  | [] -> ()
  | r :: t ->
    if is_within r e then prefix_names r e else above_names_known e t

(* Every root's parent is browsable: Inside or Above, never Outside. *)
let rec parent_of_member (p: path) (n: name) (rs: list path)
  : Lemma (requires memP (p @ [n]) rs)
          (ensures above_any p rs) =
  match rs with
  | [] -> ()
  | r :: t ->
    child_within p n;
    if r = p @ [n] then () else parent_of_member p n t

let root_parent_not_outside (p: path) (n: name) (rs: list path)
  : Lemma (requires memP (p @ [n]) rs) (ensures relation_of p (Some rs) <> Outside) =
  parent_of_member p n rs

(* Adding a root never lowers the relation: Outside < Above < Inside. *)
let rank = function
  | Outside -> 0
  | Above -> 1
  | Inside -> 2

let relation_monotone (p: path) (rs: list path) (extra: path)
  : Lemma (rank (relation_of p (Some rs)) <= rank (relation_of p (Some (extra :: rs)))) = ()
