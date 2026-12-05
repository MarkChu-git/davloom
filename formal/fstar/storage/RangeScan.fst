(* Models, in F*, the subtree query of the SQL Property Store and the order SQLite and JS give text:
     packages/database/src/properties.ts  tree (l.28-31), moved (l.38-39), copyRows, moveTree, removeTree
     packages/core/src/property-store.ts  isKeyWithin (l.35-36)
     packages/storage/src/durable-object.ts  `ORDER BY name` (l.319), object-store.ts byName (l.205-209)

   SQLite compares TEXT by the bytes of its UTF-8 (BINARY collation); a JS string is compared by
   UTF-16 code units. `tree(key)` is `path = key OR (path >= key/ AND path < key0)`.

   Proved:
     1. range_iff_prefix: for any byte strings, key/ <= s < key0 holds iff s starts with key/.
        The reason is that no byte lies between `/` (47) and `0` (48). So tree(key) selects exactly
        what isKeyWithin selects, whatever bytes a name holds. A bound one byte higher is
        not exact (range_not_tight).
     2. UTF-8 is prefix free (utf8_prefix_free), so a prefix in bytes is a prefix in characters:
        the byte-level range and the character-level `length`/`substr` in `moved` agree.
     3. moved_roundtrip: `to || substr(path, length(from) + 1)` is the path with `from` replaced by
        `to`, and rebasing it back gives the path again, so a move or copy of a tree loses no row.
     4. Order: UTF-8 byte order is code point order (utf8_order), UTF-16 order is not
        (utf16_differs): "￿" < "\u{10000}" in SQLite, the reverse in JS. Only a listing's
        order depends on it, which the adapters do not rely on.
     5. A lone surrogate is not injective in UTF-8 text (surrogate_collision): two names that
        differ only in one would be the same row. The name rules ban them (char_ok in names.bend).

   Run: fstar.exe RangeScan.fst *)
module RangeScan

open FStar.List.Tot

type bytes = list int

(* ---- 1. the range --------------------------------------------------------------------------- *)

let rec lt (a b: bytes) : bool =
  match a, b with
  | [], [] -> false
  | [], _ :: _ -> true
  | _ :: _, [] -> false
  | x :: xs, y :: ys -> x < y || (x = y && lt xs ys)

let rec is_prefix (a b: bytes) : bool =
  match a, b with
  | [], _ -> true
  | x :: xs, y :: ys -> x = y && is_prefix xs ys
  | _ -> false

let slash = 47
let zero = 48

(* `path >= key/ AND path < key0` *)
let in_range (k s: bytes) : bool = not (lt s (k @ [slash])) && lt s (k @ [zero])

let rec range_iff_prefix (k s: bytes) : Lemma (in_range k s <==> is_prefix (k @ [slash]) s) =
  match k, s with
  | [], [] -> ()
  | [], y :: ys -> ()
  | _ :: _, [] -> ()
  | x :: xs, y :: ys ->
    if x = y then range_iff_prefix xs ys else ()

(* `tree(key)`: the row itself or a row in the range; `isKeyWithin(key, root)` is the same test. *)
let tree (k s: bytes) : bool = s = k || in_range k s
let is_key_within (k root: bytes) : bool = k = root || is_prefix (root @ [slash]) k

let tree_is_key_within (k s: bytes) : Lemma (tree k s == is_key_within s k) =
  range_iff_prefix k s

(* A bound one byte higher, `key1` or `key~`, is wrong: key0 itself falls in the range. *)
let range_not_tight (k: bytes) : Lemma
  (ensures (let s = k @ [zero] in
            not (lt s (k @ [slash])) /\ lt s (k @ [zero + 1]) /\ not (is_prefix (k @ [slash]) s))) =
  let rec lt_append_ge (k: bytes) (c d: int) : Lemma (requires c < d) (ensures lt (k @ [c]) (k @ [d])) =
    match k with | [] -> () | _ :: xs -> lt_append_ge xs c d
  in
  let rec not_lt_append_le (k: bytes) (c d: int) : Lemma (requires d <= c) (ensures not (lt (k @ [c]) (k @ [d]))) =
    match k with | [] -> () | _ :: xs -> not_lt_append_le xs c d
  in
  let rec no_prefix (k: bytes) (c d: int) : Lemma (requires c <> d) (ensures not (is_prefix (k @ [c]) (k @ [d]))) =
    match k with | [] -> () | _ :: xs -> no_prefix xs c d
  in
  not_lt_append_le k zero slash;
  lt_append_ge k zero (zero + 1);
  no_prefix k slash zero

(* ---- 2. UTF-8 is prefix free ---------------------------------------------------------------- *)

type cp = int
let valid_cp (c: cp) : bool = (c >= 0 && c < 0xD800) || (c > 0xDFFF && c <= 0x10FFFF)

let utf8 (c: cp) : bytes =
  if c < 0x80 then [c]
  else if c < 0x800 then [0xC0 + c / 64; 0x80 + c % 64]
  else if c < 0x10000 then [0xE0 + c / 4096; 0x80 + (c / 64) % 64; 0x80 + c % 64]
  else [0xF0 + c / 262144; 0x80 + (c / 4096) % 64; 0x80 + (c / 64) % 64; 0x80 + c % 64]

let rec encode (s: list cp) : bytes =
  match s with
  | [] -> []
  | c :: cs -> utf8 c @ encode cs

let utf8_prefix_free (a b: cp) : Lemma
  (requires valid_cp a /\ valid_cp b /\ is_prefix (utf8 a) (utf8 b))
  (ensures a == b) = ()

let utf8_not_prefix (a b: cp) : Lemma
  (requires valid_cp a /\ valid_cp b /\ a <> b)
  (ensures not (is_prefix (utf8 a) (utf8 b))) = ()

let utf8_injective (a b: cp) : Lemma
  (requires valid_cp a /\ valid_cp b /\ utf8 a == utf8 b)
  (ensures a == b) = ()

let rec valid_string (s: list cp) : bool =
  match s with
  | [] -> true
  | c :: cs -> valid_cp c && valid_string cs

let rec is_prefix_cp (a b: list cp) : bool =
  match a, b with
  | [], _ -> true
  | x :: xs, y :: ys -> x = y && is_prefix_cp xs ys
  | _ -> false

let rec append_prefix_split (p q r s: bytes) : Lemma
  (requires not (is_prefix p r) /\ not (is_prefix r p))
  (ensures not (is_prefix (p @ q) (r @ s))) =
  match p, r with
  | x :: xs, y :: ys -> if x = y then append_prefix_split xs q ys s else ()
  | _ -> ()

let rec append_same_prefix (p q s: bytes) : Lemma
  (ensures is_prefix (p @ q) (p @ s) == is_prefix q s) =
  match p with
  | [] -> ()
  | _ :: xs -> append_same_prefix xs q s

let utf8_nonempty (c: cp) : Lemma (Cons? (utf8 c)) = ()

(* a prefix of a UTF-8 text in bytes is a prefix in characters *)
let rec bytes_prefix_iff (a b: list cp) : Lemma
  (requires valid_string a /\ valid_string b)
  (ensures is_prefix (encode a) (encode b) == is_prefix_cp a b) =
  match a, b with
  | [], _ -> ()
  | x :: xs, [] -> utf8_nonempty x
  | x :: xs, y :: ys ->
    if x = y then begin
      append_same_prefix (utf8 x) (encode xs) (encode ys);
      bytes_prefix_iff xs ys
    end else begin
      utf8_not_prefix x y;
      utf8_not_prefix y x;
      append_prefix_split (utf8 x) (encode xs) (utf8 y) (encode ys)
    end

(* ---- 3. moved ------------------------------------------------------------------------------- *)

(* `to || substr(path, length(from) + 1)`, on characters: SQLite's substr counts characters *)
let rec drop_n (n: nat) (l: list cp) : Tot (list cp) (decreases n) =
  if n = 0 then l else (match l with | [] -> [] | _ :: t -> drop_n (n - 1) t)

let moved (from to path: list cp) : list cp = to @ drop_n (length from) path

let rec drop_append (a b: list cp) : Lemma (drop_n (length a) (a @ b) == b) =
  match a with
  | [] -> ()
  | _ :: xs -> drop_append xs b

let moved_roundtrip (from to rest: list cp) : Lemma
  (ensures moved from to (from @ rest) == to @ rest /\ moved to from (to @ rest) == from @ rest) =
  drop_append from rest;
  drop_append to rest

(* ---- 4. order ------------------------------------------------------------------------------- *)

(* UTF-8 byte order is code point order. *)
let utf8_order (a b: cp) : Lemma
  (requires valid_cp a /\ valid_cp b)
  (ensures (lt (utf8 a) (utf8 b)) == (a < b)) = ()

(* UTF-16 code units of a code point *)
let utf16 (c: cp) : list int =
  if c < 0x10000 then [c]
  else [0xD800 + (c - 0x10000) / 1024; 0xDC00 + (c - 0x10000) % 1024]

let utf16_differs : squash (0xFFFF < 0x10000 /\ lt (utf16 0x10000) (utf16 0xFFFF)) =
  assert_norm (utf16 0x10000 == [0xD800; 0xDC00]);
  assert_norm (utf16 0xFFFF == [0xFFFF]);
  assert_norm (lt [0xD800; 0xDC00] [0xFFFF])

(* ---- 5. lone surrogates --------------------------------------------------------------------- *)

(* What binding a JS string to SQLite does with a lone surrogate: it becomes U+FFFD. *)
let utf8_replace (c: cp) : bytes = if c >= 0xD800 && c <= 0xDFFF then utf8 0xFFFD else utf8 c

let surrogate_collision : squash (utf8_replace 0xD800 == utf8_replace 0xD801 /\ 0xD800 <> 0xD801) =
  assert_norm (utf8_replace 0xD800 == utf8_replace 0xD801)
