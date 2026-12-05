(*
  Models the text form of a path: packages/core/src/storage.ts `pathKey` (names joined with "/"),
  packages/database/src/repositories.ts:105 `strictlyUnder`
      root >= key + "/"  AND  root < key + "0"
  (the lock table's range for the roots strictly under a folder) and
  packages/core/src/scope.ts:12-19 `parseScope` (split on "/", drop empty parts).
  A name is a list of bytes (UTF-8); SQLite's BINARY collation, which dav_locks.root uses, orders
  text by those bytes with a shorter text first, which is `lt` below.

  Proved:
    range_iff          for every text s and key k: k + "/" <= s < k + "0"  <=>  s starts with k + "/"
                       ("0" is the byte after "/", so the range is exactly the prefix k + "/")
    strictly_under     for non-empty folders and valid names: root lies strictly under folder as a
                       list of names  <=>  its key starts with folder's key + "/"
                       (so `/a` never takes `/ab`, and `/a/b` never takes `/a b` or `/a-b`)
    parse_names_valid  every name parseScope keeps is non-empty and holds no "/"
    parse_join         parseScope reads back exactly the names of a valid path;
                       parse_leading, parse_trailing and parse_doubled: extra "/" change nothing
  The proofs need "no name holds /": isValidName guarantees it (laws/names.bend). Without it two
  different paths share one key (`distinct_paths_same_key`), which is why that rule is load-bearing.
*)
module Keys

open FStar.List.Tot

type bytes = list nat
type path = list bytes

let slash : nat = 47
let zero : nat = 48

(* SQLite BINARY text order: memcmp of the UTF-8 bytes, then the shorter first. *)
let rec lt (a b: bytes) : Tot bool (decreases a) =
  match a, b with
  | [], [] -> false
  | [], _ :: _ -> true
  | _ :: _, [] -> false
  | x :: xs, y :: ys -> x < y || (x = y && lt xs ys)

let rec has_prefix (s p: bytes) : Tot bool (decreases p) =
  match p, s with
  | [], _ -> true
  | _, [] -> false
  | y :: ys, x :: xs -> x = y && has_prefix xs ys

let rec range_iff (k s: bytes)
  : Lemma (ensures ((not (lt s (k @ [slash]))) && lt s (k @ [zero])) = has_prefix s (k @ [slash]))
          (decreases k) =
  match k, s with
  | [], [] -> ()
  | [], _ :: _ -> ()
  | _ :: _, [] -> ()
  | c :: kt, x :: xs -> if x = c then range_iff kt xs else ()

(* storage.ts pathKey: names.join("/") *)
let rec join (p: path) : bytes =
  match p with
  | [] -> []
  | [n] -> n
  | n :: r -> n @ (slash :: join r)

let valid_name (n: bytes) : bool = Cons? n && not (mem slash n)

let rec valid_path (p: path) : bool =
  match p with
  | [] -> true
  | n :: r -> valid_name n && valid_path r

(* Without the rule, two paths share a key. *)
let distinct_paths_same_key ()
  : Lemma (join [[97; slash; 98]] == join [[97]; [98]] /\ [[97; slash; 98]] <> [[97]; [98]]) = ()

let rec is_within (inner outer: path) : bool =
  match outer, inner with
  | [], _ -> true
  | o :: os, i :: is -> o = i && is_within is os
  | _, _ -> false

(* a prefix with a "/" in it cannot be a prefix of a text without one *)
let rec slash_needed (s p: bytes)
  : Lemma (requires has_prefix s p /\ mem slash p /\ not (mem slash s)) (ensures False) (decreases p) =
  match p, s with
  | y :: ys, x :: xs -> if y = slash then () else slash_needed xs ys
  | _ -> ()

let rec has_prefix_append (u s p: bytes)
  : Lemma (ensures has_prefix (u @ s) (u @ p) = has_prefix s p) (decreases u) =
  match u with
  | [] -> ()
  | _ :: t -> has_prefix_append t s p

(* u + "/" + x starts with v + "/" + y, u and v without "/": u = v and x starts with y *)
let rec cancel (u v x y: bytes)
  : Lemma (requires not (mem slash u) /\ not (mem slash v) /\
                    has_prefix (u @ (slash :: x)) (v @ (slash :: y)))
          (ensures u == v /\ has_prefix x y) (decreases u) =
  match u, v with
  | [], [] -> ()
  | [], _ :: _ -> ()
  | _ :: _, [] -> ()
  | a :: ut, b :: vt -> cancel ut vt x y

let rec mem_slash_in (n x: bytes)
  : Lemma (ensures mem slash (n @ (slash :: x))) (decreases n) =
  match n with
  | [] -> ()
  | _ :: t -> mem_slash_in t x

let valid_head (n: bytes) (r: path)
  : Lemma (requires valid_path (n :: r)) (ensures not (mem slash n) /\ valid_path r) = ()

let join_cons (n: bytes) (r: path)
  : Lemma (requires Cons? r) (ensures join (n :: r) == n @ (slash :: join r)) = ()

let append_cons_slash (n: bytes) (x: bytes) (y: bytes)
  : Lemma (ensures (n @ (slash :: x)) @ y == n @ (slash :: (x @ y))) =
  FStar.List.Tot.Properties.append_assoc n (slash :: x) y

(* The folder key of the lock query is "key/": roots strictly under the folder, as names, are the
   roots whose key starts with it. The folder is non-empty: the root folder is the "1 = 1" case. *)
let rec strictly_under (a b: path)
  : Lemma (requires valid_path a /\ valid_path b /\ Cons? b)
          (ensures (is_within a b && length a > length b) = has_prefix (join a) (join b @ [slash]))
          (decreases b) =
  match a, b with
  | [], _ -> ()
  | na :: ra, nb :: rb ->
    valid_head na ra;
    valid_head nb rb;
    (match ra, rb with
     | [], [] ->
       (* join a = na has no "/", the folder's key + "/" has one *)
       if has_prefix na (nb @ [slash]) then (mem_slash_in nb []; slash_needed na (nb @ [slash]))
     | [], _ :: _ ->
       join_cons nb rb;
       append_cons_slash nb (join rb) [slash];
       if has_prefix na (nb @ (slash :: (join rb @ [slash]))) then
         (mem_slash_in nb (join rb @ [slash]);
          slash_needed na (nb @ (slash :: (join rb @ [slash]))))
     | _ :: _, [] ->
       join_cons na ra;
       if has_prefix (na @ (slash :: join ra)) (nb @ (slash :: [])) then
         cancel na nb (join ra) []
       else if na = nb then has_prefix_append na (slash :: join ra) (slash :: [])
     | _ :: _, _ :: _ ->
       join_cons na ra;
       join_cons nb rb;
       append_cons_slash nb (join rb) [slash];
       strictly_under ra rb;
       if has_prefix (na @ (slash :: join ra)) (nb @ (slash :: (join rb @ [slash]))) then
         cancel na nb (join ra) (join rb @ [slash])
       else if na = nb then
         has_prefix_append na (slash :: join ra) (slash :: (join rb @ [slash])))

(* --- parseScope: split on "/" and keep the non-empty parts ----------------------------------- *)

(* JavaScript String.split("/") *)
let rec split (s: bytes) : list bytes =
  match s with
  | [] -> [[]]
  | c :: t ->
    let rest = split t in
    if c = slash then [] :: rest
    else (match rest with | h :: r -> (c :: h) :: r | [] -> [[c]])

let rec keep_nonempty (l: list bytes) : list bytes =
  match l with
  | [] -> []
  | [] :: t -> keep_nonempty t
  | h :: t -> h :: keep_nonempty t

let parse (s: bytes) : path = keep_nonempty (split s)

let rec split_no_slash (s: bytes)
  : Lemma (ensures forall (n: bytes). memP n (split s) ==> not (mem slash n)) =
  match s with
  | [] -> ()
  | c :: t -> split_no_slash t

let rec keep_sub (l: list bytes)
  : Lemma (ensures forall (n: bytes). memP n (keep_nonempty l) ==> (memP n l /\ Cons? n)) =
  match l with
  | [] -> ()
  | _ :: t -> keep_sub t

let parse_names_valid (s: bytes)
  : Lemma (ensures valid_path (parse s)) =
  split_no_slash s;
  keep_sub (split s);
  let rec all (p: path)
    : Lemma (requires forall (n: bytes). memP n p ==> valid_name n) (ensures valid_path p) =
    match p with
    | [] -> ()
    | _ :: t -> all t in
  all (parse s)
(* A valid path's text parses back to it, and a leading or trailing "/" changes nothing. *)
let rec split_prepend (n: bytes) (s: bytes)
  : Lemma (requires not (mem slash n)) (ensures split (n @ (slash :: s)) == n :: split s) (decreases n) =
  match n with
  | [] -> ()
  | c :: t -> split_prepend t s

let rec split_single (n: bytes)
  : Lemma (requires not (mem slash n) /\ Cons? n) (ensures split n == [n]) (decreases n) =
  match n with
  | [c] -> ()
  | c :: t -> split_single t

let rec parse_join (p: path)
  : Lemma (requires valid_path p) (ensures parse (join p) == p) (decreases p) =
  match p with
  | [] -> ()
  | [n] -> split_single n
  | n :: r -> join_cons n r; split_prepend n (join r); parse_join r

let parse_leading (s: bytes) : Lemma (parse (slash :: s) == parse s) = ()

let rec split_trailing (s: bytes)
  : Lemma (ensures split (s @ [slash]) == split s @ [[]]) (decreases s) =
  match s with
  | [] -> ()
  | _ :: t -> split_trailing t

let rec keep_trailing (l: list bytes)
  : Lemma (ensures keep_nonempty (l @ [[]]) == keep_nonempty l) (decreases l) =
  match l with
  | [] -> ()
  | _ :: t -> keep_trailing t

let parse_trailing (s: bytes) : Lemma (parse (s @ [slash]) == parse s) =
  split_trailing s;
  keep_trailing (split s)

(* a doubled "/" between two names is a leading "/" of the rest *)
let parse_doubled (n s: bytes)
  : Lemma (requires not (mem slash n) /\ Cons? n)
          (ensures parse (n @ (slash :: slash :: s)) == n :: parse s) =
  split_prepend n (slash :: s)
