(* Models, in F*, the key encoding of the object-store adapter:
     packages/storage/src/object-store.ts  fileKey (l.181), markerKey (l.184-185), pathOfKey (l.196-203),
     and the subtree tests that probe/keysOf/readTree make with `key.startsWith(markerKey(..))`.

   A character is an int (a code point); `/` is 47. A name is a list of characters, a path a list of
   names, a key a list of characters. The model keeps what isValidName/isValidPath decide that
   matters here: a name is non-empty and holds no `/` (packages/laws/src/names.bend, char_ok and
   name_ok).

   Proved:
     1. pathOfKey inverts fileKey and markerKey on valid non-root paths (the encoding is injective,
        and a file key never equals a marker key).
     2. Prefix faithfulness: markerKey(a) is a prefix of markerKey(b) iff a is a prefix of b, and
        markerKey(a) is a prefix of fileKey(b) iff a is a proper prefix of b. So listing under `/a/`
        never returns `/ab/x`, and a key that starts with two markers lies under the longer one.
     3. Disjoint subtrees: when neither path is a prefix of the other (`inside` false in transfer),
        no key lies under both markers, so a copy or move can neither write into nor delete the
        other tree's keys.

   Run: fstar.exe KeyEncoding.fst *)
module KeyEncoding

open FStar.List.Tot

let slash : int = 47

type chars = list int
type name = chars
type path = list name

let rec no_slash (c: chars) : bool =
  match c with
  | [] -> true
  | x :: xs -> x <> slash && no_slash xs

(* isValidName, as far as the key encoding needs it. *)
let valid_name (n: name) : bool = Cons? n && no_slash n

let rec valid_path (p: path) : bool =
  match p with
  | [] -> true
  | n :: ns -> valid_name n && valid_path ns

(* `path.join("/")` *)
let rec join (p: path) : chars =
  match p with
  | [] -> []
  | [n] -> n
  | n :: rest -> n @ (slash :: join rest)

(* fileKey: prefix ++ join *)
let file_key (prefix: chars) (p: path) : chars = prefix @ join p

(* markerKey: the root's marker is the prefix; others end at `/` *)
let marker_key (prefix: chars) (p: path) : chars =
  if Nil? p then prefix else prefix @ (join p @ [slash])

(* `rest.split("/")`: the names between slashes *)
let rec split (c: chars) : path =
  match c with
  | [] -> [[]]
  | x :: xs ->
    let rest = split xs in
    if x = slash then [] :: rest
    else (match rest with | h :: t -> (x :: h) :: t | [] -> [[x]])

let rec split_nonempty (c: chars) : Lemma (Cons? (split c)) =
  match c with
  | [] -> ()
  | _ :: xs -> split_nonempty xs

(* split . join = id on valid non-empty paths *)
let rec split_join (p: path) : Lemma
  (requires valid_path p /\ Cons? p)
  (ensures split (join p) == p)
  (decreases p) =
  match p with
  | [n] -> assert (no_slash n); split_no_slash n
  | n :: rest ->
    split_join rest;
    split_prefix n (slash :: join rest)

(* a name without `/` followed by `/ ++ tail` splits into the name and then the split of tail *)
and split_no_slash (n: name) : Lemma
  (requires no_slash n /\ Cons? n)
  (ensures split n == [n]) (decreases n) =
  match n with
  | [x] -> ()
  | x :: xs -> split_no_slash xs

and split_prefix (n: name) (tail: chars) : Lemma
  (requires no_slash n /\ Cons? n /\ Cons? tail /\ hd tail = slash)
  (ensures split (n @ tail) == n :: split (tl tail))
  (decreases n) =
  match n with
  | [x] -> ()
  | x :: xs -> split_prefix xs tail

(* pathOfKey on the part after the prefix: `rest.endsWith("/")` decides file or collection *)
type kind = | File | Collection

let rec last_is_slash (c: chars) : bool =
  match c with
  | [] -> false
  | [x] -> x = slash
  | _ :: xs -> last_is_slash xs

let rec drop_last (c: chars) : chars =
  match c with
  | [] -> []
  | [_] -> []
  | x :: xs -> x :: drop_last xs

let path_of_rest (rest: chars) : option (path * kind) =
  let marker = last_is_slash rest in
  let p = split (if marker then drop_last rest else rest) in
  if valid_path p then Some (p, (if marker then Collection else File)) else None

let rec strip_prefix (prefix key: chars) : option chars =
  match prefix, key with
  | [], _ -> Some key
  | x :: xs, y :: ys -> if x = y then strip_prefix xs ys else None
  | _ -> None

(* pathOfKey: null for a key outside the prefix, the root's own key, or an invalid name *)
let path_of_key (prefix key: chars) : option (path * kind) =
  match strip_prefix prefix key with
  | None -> None
  | Some [] -> None
  | Some rest -> path_of_rest rest

let rec strip_append (prefix rest: chars) : Lemma (strip_prefix prefix (prefix @ rest) == Some rest) =
  match prefix with
  | [] -> ()
  | _ :: xs -> strip_append xs rest

let rec last_is_slash_append (a b: chars) : Lemma
  (requires Cons? b)
  (ensures last_is_slash (a @ b) == last_is_slash b) =
  match a with
  | [] -> ()
  | _ :: xs -> (match b with | [] -> () | _ -> last_is_slash_append xs b)

let rec drop_last_append (a: chars) : Lemma (drop_last (a @ [slash]) == a) =
  match a with
  | [] -> ()
  | _ :: xs -> drop_last_append xs

(* a valid join never ends at `/` *)
let rec join_last_not_slash (p: path) : Lemma
  (requires valid_path p /\ Cons? p)
  (ensures Cons? (join p) /\ not (last_is_slash (join p))) =
  match p with
  | [n] -> last_not_slash n
  | n :: (r0 :: r1) ->
    join_last_not_slash (r0 :: r1);
    last_is_slash_append n (slash :: join (r0 :: r1))

and last_not_slash (n: name) : Lemma
  (requires no_slash n /\ Cons? n)
  (ensures not (last_is_slash n)) =
  match n with
  | [_] -> ()
  | _ :: xs -> last_not_slash xs

let join_nonempty (p: path) : Lemma
  (requires valid_path p /\ Cons? p)
  (ensures Cons? (join p)) = join_last_not_slash p

(* 1. The round trips. *)
let file_key_roundtrip (prefix: chars) (p: path) : Lemma
  (requires valid_path p /\ Cons? p)
  (ensures path_of_key prefix (file_key prefix p) == Some (p, File)) =
  join_nonempty p;
  join_last_not_slash p;
  strip_append prefix (join p);
  split_join p

let marker_key_roundtrip (prefix: chars) (p: path) : Lemma
  (requires valid_path p /\ Cons? p)
  (ensures path_of_key prefix (marker_key prefix p) == Some (p, Collection)) =
  join_nonempty p;
  strip_append prefix (join p @ [slash]);
  last_is_slash_append (join p) [slash];
  drop_last_append (join p);
  split_join p

(* Injectivity follows: two valid non-root paths with the same key are equal, and a file key never
   equals a marker key. *)
let file_key_injective (prefix: chars) (a b: path) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b /\ file_key prefix a == file_key prefix b)
  (ensures a == b) =
  file_key_roundtrip prefix a;
  file_key_roundtrip prefix b

let marker_key_injective (prefix: chars) (a b: path) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b /\ marker_key prefix a == marker_key prefix b)
  (ensures a == b) =
  marker_key_roundtrip prefix a;
  marker_key_roundtrip prefix b

let file_marker_distinct (prefix: chars) (a b: path) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b)
  (ensures file_key prefix a =!= marker_key prefix b) =
  file_key_roundtrip prefix a;
  marker_key_roundtrip prefix b

(* 2. Prefix faithfulness. is_prefix is `key.startsWith(marker)`. *)
let rec is_prefix (a b: chars) : bool =
  match a, b with
  | [], _ -> true
  | x :: xs, y :: ys -> x = y && is_prefix xs ys
  | _ -> false

let rec is_prefix_path (a b: path) : bool =
  match a, b with
  | [], _ -> true
  | x :: xs, y :: ys -> x = y && is_prefix_path xs ys
  | _ -> false

let rec is_prefix_append (a b c: chars) : Lemma
  (ensures is_prefix a (a @ c) /\ (is_prefix b c ==> is_prefix (a @ b) (a @ c))) =
  match a with
  | [] -> ()
  | _ :: xs -> is_prefix_append xs b c

let rec is_prefix_append_inv (a b c: chars) : Lemma
  (requires is_prefix (a @ b) (a @ c))
  (ensures is_prefix b c) =
  match a with
  | [] -> ()
  | _ :: xs -> is_prefix_append_inv xs b c

(* A name followed by `/` is a prefix of a longer key only at a name boundary: names hold no `/`. *)
let rec name_boundary (x y s t: chars) : Lemma
  (requires no_slash x /\ no_slash y /\ Cons? x /\ Cons? y /\ (t == [] \/ hd t = slash)
            /\ is_prefix (x @ (slash :: s)) (y @ t))
  (ensures x == y /\ is_prefix (slash :: s) t)
  (decreases x) =
  match x, y with
  | [a], [b] -> ()
  | [a], b :: (_ :: _) -> ()
  | a :: (_ :: _), [b] -> ()
  | a :: xs, b :: ys -> name_boundary xs ys s t

let join_cons (n: name) (r0: name) (r1: path) (s: chars) : Lemma
  (join (n :: (r0 :: r1)) @ s == n @ (slash :: (join (r0 :: r1) @ s))) =
  FStar.List.Tot.Properties.append_assoc n (slash :: join (r0 :: r1)) s

(* `t` is what follows a key's last name: nothing for a file, `/` for a marker. *)
let tail_ok (t: chars) : bool = t = [] || t = [slash]

let rec prefix_inv (a b: path) (t: chars) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b /\ tail_ok t
            /\ is_prefix (join a @ [slash]) (join b @ t))
  (ensures is_prefix_path a b /\ (length a == length b ==> t == [slash]))
  (decreases a) =
  match a, b with
  | [x], [y] -> name_boundary x y [] t
  | [x], y :: (ys0 :: ys1) -> join_cons y ys0 ys1 t; name_boundary x y [] (slash :: (join (ys0 :: ys1) @ t))
  | x :: (xs0 :: xs1), [y] ->
    join_cons x xs0 xs1 [slash];
    name_boundary x y (join (xs0 :: xs1) @ [slash]) t
  | x :: (xs0 :: xs1), y :: (ys0 :: ys1) ->
    join_cons x xs0 xs1 [slash];
    join_cons y ys0 ys1 t;
    name_boundary x y (join (xs0 :: xs1) @ [slash]) (slash :: (join (ys0 :: ys1) @ t));
    prefix_inv (xs0 :: xs1) (ys0 :: ys1) t

let rec prefix_fwd (a b: path) (t: chars) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b /\ tail_ok t
            /\ is_prefix_path a b /\ (length a < length b \/ t == [slash]))
  (ensures is_prefix (join a @ [slash]) (join b @ t))
  (decreases a) =
  match a, b with
  | [x], [y] -> is_prefix_append x [slash] t
  | [x], y :: (ys0 :: ys1) -> join_cons y ys0 ys1 t; is_prefix_append x [slash] (slash :: (join (ys0 :: ys1) @ t))
  | x :: (xs0 :: xs1), y :: (ys0 :: ys1) ->
    join_cons x xs0 xs1 [slash];
    join_cons y ys0 ys1 t;
    prefix_fwd (xs0 :: xs1) (ys0 :: ys1) t;
    is_prefix_append x (slash :: (join (xs0 :: xs1) @ [slash])) (slash :: (join (ys0 :: ys1) @ t))

let rec prefix_path_len (a b: path) : Lemma
  (requires is_prefix_path a b) (ensures length a <= length b) =
  match a, b with
  | _ :: xs, _ :: ys -> prefix_path_len xs ys
  | _ -> ()

let keys_unfold (p: path) : Lemma
  (requires Cons? p)
  (ensures marker_key [] p == join p @ [slash] /\ file_key [] p == join p /\ join p @ [] == join p) =
  FStar.List.Tot.Properties.append_l_nil (join p)

(* The statements the adapter relies on, as iff. *)
let marker_prefix_of_file (a b: path) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b)
  (ensures is_prefix (marker_key [] a) (file_key [] b) <==> (is_prefix_path a b /\ length a < length b)) =
  keys_unfold a; keys_unfold b;
  if is_prefix (marker_key [] a) (file_key [] b) then (prefix_inv a b []; prefix_path_len a b)
  else if is_prefix_path a b && length a < length b then prefix_fwd a b []
  else ()

let marker_prefix_of_marker (a b: path) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b)
  (ensures is_prefix (marker_key [] a) (marker_key [] b) <==> is_prefix_path a b) =
  keys_unfold a; keys_unfold b;
  if is_prefix (marker_key [] a) (marker_key [] b) then prefix_inv a b [slash]
  else if is_prefix_path a b then prefix_fwd a b [slash]
  else ()

(* The motivating case: the children of /a are not the keys of /ab. With a = [a], b = [ab, x]:
   marker(a) = "a/" is not a prefix of "ab/x". *)
let a_is_not_ab () : Lemma (is_prefix (marker_key [] [[97]]) (file_key [] [[97; 98]; [120]]) == false) =
  assert_norm (marker_key [] [[97]] == [97; 47]);
  assert_norm (file_key [] [[97; 98]; [120]] == [97; 98; 47; 120]);
  assert_norm (is_prefix [97; 47] [97; 98; 47; 120] == false)

(* 3. Disjoint subtrees. A key under both markers means one marker is a prefix of the other, which
   makes one path a prefix of the other: the case `inside` refuses. *)
let rec both_prefixes (a b k: chars) : Lemma
  (requires is_prefix a k /\ is_prefix b k)
  (ensures is_prefix a b \/ is_prefix b a) =
  match a, b, k with
  | x :: xs, y :: ys, z :: zs -> both_prefixes xs ys zs
  | _ -> ()

let subtrees_disjoint (a b: path) (k: chars) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b
            /\ is_prefix (marker_key [] a) k /\ is_prefix (marker_key [] b) k)
  (ensures is_prefix_path a b \/ is_prefix_path b a) =
  both_prefixes (marker_key [] a) (marker_key [] b) k;
  keys_unfold a; keys_unfold b;
  if is_prefix (marker_key [] a) (marker_key [] b) then marker_prefix_of_marker a b
  else marker_prefix_of_marker b a

(* `inside` in transfer: isWithin(to, from) || (to.length > 0 && isWithin(from, to)), that is, one
   path is a prefix of the other. When it is false, the file key of one path is not the other's,
   and neither marker is a prefix of the other's file key or marker: a copy writes none of the keys
   of the source tree and a removal of the replaced destination deletes none of them. *)
let rec prefix_path_refl (p: path) : Lemma (is_prefix_path p p) =
  match p with
  | [] -> ()
  | _ :: xs -> prefix_path_refl xs

let not_inside_disjoint (a b: path) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b
            /\ not (is_prefix_path a b) /\ not (is_prefix_path b a))
  (ensures file_key [] a <> file_key [] b
           /\ not (is_prefix (marker_key [] a) (file_key [] b))
           /\ not (is_prefix (marker_key [] b) (file_key [] a))
           /\ not (is_prefix (marker_key [] a) (marker_key [] b))
           /\ not (is_prefix (marker_key [] b) (marker_key [] a))) =
  marker_prefix_of_file a b;
  marker_prefix_of_file b a;
  marker_prefix_of_marker a b;
  marker_prefix_of_marker b a;
  keys_unfold a; keys_unfold b;
  if file_key [] a = file_key [] b then (file_key_injective [] a b; prefix_path_refl a)

(* The case `inside` refuses and the keys would clash: moving /a to /a/b copies the keys of /a
   under marker(/a/b), which are themselves keys of /a's subtree. *)
let inside_clashes (a b: path) : Lemma
  (requires valid_path a /\ valid_path b /\ Cons? a /\ Cons? b /\ is_prefix_path a b /\ length a < length b)
  (ensures is_prefix (marker_key [] a) (marker_key [] b)) =
  marker_prefix_of_marker a b
