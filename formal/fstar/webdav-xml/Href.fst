(*
  Models packages/webdav/src/paths.ts:

    hrefOf        (paths.ts:23)  path.map(encodeURIComponent).join("/") under the base path
    parseDavPath  (paths.ts:5)   pathname.split("/"), drop empty segments, decodeURIComponent each

  A name is a sequence of Unicode scalar values (the name law refuses a lone surrogate, so
  encodeURIComponent never throws on a stored name). encodeURIComponent writes each UTF-8 byte of a
  character outside A-Z a-z 0-9 - _ . ! ~ * ' ( ) as %XX with upper-case hex; decodeURIComponent
  reads %XX bytes in either case, takes a lead byte and its continuation bytes together, and
  refuses (URIError, so the handler answers 400) a stray continuation byte, an overlong form, a
  surrogate and a value above U+10FFFF. The request path reaches decode as `URL.pathname`, which is
  ASCII.

  What is proved
    decode_encode    decode(encode(name)) = name for every name
    encode_safe      the encoding holds only unreserved characters, `%` and hex digits: no `/ ? # & < >`,
                     so the href is one path segment, and it needs no XML escaping
    encode_inj       two names with one encoding are one name
    path_roundtrip   parseDavPath(hrefOf(path)) = path for every path of non-empty names without `/`
    dots             only the names `.` and `..` encode to a dot segment, and the name law refuses both
*)
module Href

#set-options "--split_queries always"

open FStar.List.Tot
open FStar.Mul

type cp = c: nat{c <= 0x10FFFF /\ not (0xD800 <= c && c <= 0xDFFF)}
type byte = b: nat{b < 256}

let unreserved (c: nat) =
  (65 <= c && c <= 90) || (97 <= c && c <= 122) || (48 <= c && c <= 57)
  || c = 45 || c = 95 || c = 46 || c = 33 || c = 126 || c = 42 || c = 39 || c = 40 || c = 41

let hex_digit (n: nat{n < 16}) : nat = if n < 10 then 48 + n else 55 + n

let hex_is_upper (c: nat) = (48 <= c && c <= 57) || (65 <= c && c <= 70)

let pct (b: byte) : list nat = [37; hex_digit (b / 16); hex_digit (b % 16)]

(* UTF-8, as TextEncoder and encodeURIComponent write it *)
let utf8 (c: cp) : list byte =
  if c < 0x80 then [c]
  else if c < 0x800 then [0xC0 + c / 64; 0x80 + c % 64]
  else if c < 0x10000 then [0xE0 + c / 4096; 0x80 + (c / 64) % 64; 0x80 + c % 64]
  else [0xF0 + c / 262144; 0x80 + (c / 4096) % 64; 0x80 + (c / 64) % 64; 0x80 + c % 64]

(* unreserved ASCII as is, else every UTF-8 byte of the character as %XX: concatMap pct (utf8 c),
   written out by case so that the proofs can follow it (enc_cp_is_concat below) *)
let enc_cp (c: cp) : list nat =
  if c < 128 && unreserved c then [c]
  else if c < 0x80 then pct c
  else if c < 0x800 then pct (0xC0 + c / 64) @ pct (0x80 + c % 64)
  else if c < 0x10000 then pct (0xE0 + c / 4096) @ (pct (0x80 + (c / 64) % 64) @ pct (0x80 + c % 64))
  else
    pct (0xF0 + c / 262144) @ (pct (0x80 + (c / 4096) % 64) @
      (pct (0x80 + (c / 64) % 64) @ pct (0x80 + c % 64)))

let scalar_ok (c: nat) = c <= 0x10FFFF && not (0xD800 <= c && c <= 0xDFFF)

(* a name: a list of Unicode scalar values *)
type name = n: list nat{for_all scalar_ok n}

let rec encode (n: name) : Tot (list nat) (decreases n) =
  match n with
  | [] -> []
  | c :: t -> enc_cp c @ encode t

(* ---- decodeURIComponent -------------------------------------------------------------------- *)

let hex_val (c: nat) : option (n: nat{n < 16}) =
  if 48 <= c && c <= 57 then Some (c - 48)
  else if 65 <= c && c <= 70 then Some (c - 55)
  else if 97 <= c && c <= 102 then Some (c - 87)
  else None

let read_byte (s: list nat) : option (byte & (r: list nat{length r + 3 = length s})) =
  match s with
  | 37 :: a :: b :: r ->
    (match hex_val a, hex_val b with
     | Some x, Some y -> Some (x * 16 + y, r)
     | _ -> None)
  | _ -> None

let cont (b: byte) = 0x80 <= b && b < 0xC0

let scalar (v: nat) = v <= 0x10FFFF && not (0xD800 <= v && v <= 0xDFFF)

let cons_ (c: nat) (r: option (list nat)) : option (list nat) =
  match r with
  | Some x -> Some (c :: x)
  | None -> None

let rec decode (s: list nat) : Tot (option (list nat)) (decreases (length s)) =
  match s with
  | [] -> Some []
  | 37 :: _ ->
    (match read_byte s with
     | None -> None
     | Some (b0, r0) ->
       if b0 < 0x80 then cons_ b0 (decode r0)
       else if b0 < 0xC0 then None
       else if b0 < 0xE0 then
         (match read_byte r0 with
          | Some (b1, r1) ->
            let v = (b0 - 0xC0) * 64 + (b1 - 0x80) in
            if cont b1 && v >= 0x80 then cons_ v (decode r1) else None
          | None -> None)
       else if b0 < 0xF0 then
         (match read_byte r0 with
          | Some (b1, r1) ->
            (match read_byte r1 with
             | Some (b2, r2) ->
               let v = (b0 - 0xE0) * 4096 + (b1 - 0x80) * 64 + (b2 - 0x80) in
               if cont b1 && cont b2 && v >= 0x800 && scalar v then cons_ v (decode r2) else None
             | None -> None)
          | None -> None)
       else if b0 < 0xF8 then
         (match read_byte r0 with
          | Some (b1, r1) ->
            (match read_byte r1 with
             | Some (b2, r2) ->
               (match read_byte r2 with
                | Some (b3, r3) ->
                  let v = (b0 - 0xF0) * 262144 + (b1 - 0x80) * 4096 + (b2 - 0x80) * 64 + (b3 - 0x80) in
                  if cont b1 && cont b2 && cont b3 && v >= 0x10000 && scalar v
                  then cons_ v (decode r3) else None
                | None -> None)
             | None -> None)
          | None -> None)
       else None)
  | c :: r -> cons_ c (decode r)


(* ---- encode is a left inverse of decode, one character at a time --------------------------- *)

let hex_roundtrip (x: nat{x < 16}) : Lemma (ensures hex_val (hex_digit x) == Some x) = ()

let read_pct (b: byte) (r: list nat)
    : Lemma (ensures (match read_byte (pct b @ r) with
                      | Some (x, y) -> x == b /\ y == r
                      | None -> False)) =
  hex_roundtrip (b / 16);
  hex_roundtrip (b % 16);
  assert (pct b @ r == 37 :: hex_digit (b / 16) :: hex_digit (b % 16) :: r);
  assert ((b / 16) * 16 + b % 16 == b)

let pct_cons (b: byte) (r: list nat)
    : Lemma (ensures pct b @ r == 37 :: hex_digit (b / 16) :: hex_digit (b % 16) :: r) = ()

let decode_pct1 (c: nat{c < 0x80}) (rest: list nat)
    : Lemma (ensures decode (pct c @ rest) == cons_ c (decode rest)) =
  read_pct c rest;
  pct_cons c rest

let decode_pct2 (c: cp{0x80 <= c /\ c < 0x800}) (rest: list nat)
    : Lemma (ensures decode (pct (0xC0 + c / 64) @ (pct (0x80 + c % 64) @ rest))
                     == cons_ c (decode rest)) =
  let b0 = 0xC0 + c / 64 in
  let b1 = 0x80 + c % 64 in
  read_pct b0 (pct b1 @ rest);
  read_pct b1 rest;
  pct_cons b0 (pct b1 @ rest)

let decode_pct3 (c: cp{0x800 <= c /\ c < 0x10000}) (rest: list nat)
    : Lemma (ensures decode (pct (0xE0 + c / 4096) @ (pct (0x80 + (c / 64) % 64) @
                             (pct (0x80 + c % 64) @ rest)))
                     == cons_ c (decode rest)) =
  let b0 = 0xE0 + c / 4096 in
  let b1 = 0x80 + (c / 64) % 64 in
  let b2 = 0x80 + c % 64 in
  read_pct b0 (pct b1 @ (pct b2 @ rest));
  read_pct b1 (pct b2 @ rest);
  read_pct b2 rest;
  pct_cons b0 (pct b1 @ (pct b2 @ rest))

let decode_pct4 (c: cp{0x10000 <= c}) (rest: list nat)
    : Lemma (ensures decode (pct (0xF0 + c / 262144) @ (pct (0x80 + (c / 4096) % 64) @
                             (pct (0x80 + (c / 64) % 64) @ (pct (0x80 + c % 64) @ rest))))
                     == cons_ c (decode rest)) =
  let b0 = 0xF0 + c / 262144 in
  let b1 = 0x80 + (c / 4096) % 64 in
  let b2 = 0x80 + (c / 64) % 64 in
  let b3 = 0x80 + c % 64 in
  assert (b0 < 0xF8 /\ b0 >= 0xF0 /\ b1 < 0xC0 /\ b2 < 0xC0 /\ b3 < 0xC0);
  assert ((b0 - 0xF0) * 262144 + (b1 - 0x80) * 4096 + (b2 - 0x80) * 64 + (b3 - 0x80) == c);
  read_pct b0 (pct b1 @ (pct b2 @ (pct b3 @ rest)));
  read_pct b1 (pct b2 @ (pct b3 @ rest));
  read_pct b2 (pct b3 @ rest);
  read_pct b3 rest;
  pct_cons b0 (pct b1 @ (pct b2 @ (pct b3 @ rest)))

let decode_cp (c: cp) (rest: list nat)
    : Lemma (ensures decode (enc_cp c @ rest) == cons_ c (decode rest)) =
  if c < 128 && unreserved c then ()
  else if c < 0x80 then decode_pct1 c rest
  else if c < 0x800 then
    (append_assoc (pct (0xC0 + c / 64)) (pct (0x80 + c % 64)) rest; decode_pct2 c rest)
  else if c < 0x10000 then
    (append_assoc (pct (0x80 + (c / 64) % 64)) (pct (0x80 + c % 64)) rest;
     append_assoc (pct (0xE0 + c / 4096)) (pct (0x80 + (c / 64) % 64) @ pct (0x80 + c % 64)) rest;
     decode_pct3 c rest)
  else
    (append_assoc (pct (0x80 + (c / 64) % 64)) (pct (0x80 + c % 64)) rest;
     append_assoc (pct (0x80 + (c / 4096) % 64)) (pct (0x80 + (c / 64) % 64) @ pct (0x80 + c % 64)) rest;
     append_assoc (pct (0xF0 + c / 262144))
       (pct (0x80 + (c / 4096) % 64) @ (pct (0x80 + (c / 64) % 64) @ pct (0x80 + c % 64))) rest;
     decode_pct4 c rest)

let enc_cp_is_concat (c: cp)
    : Lemma (ensures enc_cp c == (if c < 128 && unreserved c then [c] else concatMap pct (utf8 c))) =
  if c < 128 && unreserved c then ()
  else if c < 0x80 then append_l_nil (pct c)
  else if c < 0x800 then append_l_nil (pct (0x80 + c % 64))
  else if c < 0x10000 then append_l_nil (pct (0x80 + c % 64))
  else append_l_nil (pct (0x80 + c % 64))

let rec decode_encode (n: name)
    : Lemma (ensures decode (encode n) == Some (n <: list nat)) (decreases n) =
  match n with
  | [] -> ()
  | c :: t ->
    decode_encode t;
    decode_cp c (encode t)

(* encode is injective: it has a left inverse *)
let encode_inj (a b: name)
    : Lemma (requires encode a == encode b) (ensures a == b) =
  decode_encode a;
  decode_encode b

(* A segment that URL parsing would take for a dot segment (`.` or `..`) is the encoding of the
   name `.` or `..` only, and the name law refuses both. *)
let dot_segments (n: name)
    : Lemma (requires encode n == [46] \/ encode n == [46; 46])
            (ensures n == [46] \/ n == [46; 46]) =
  let dot: name = [46] in
  let dots: name = [46; 46] in
  assert_norm (encode dot == [46]);
  assert_norm (encode dots == [46; 46]);
  if encode n = [46] then encode_inj n dot else encode_inj n dots

(* ---- what an encoding holds ---------------------------------------------------------------- *)

let safe_char (c: nat) = unreserved c || c = 37 || hex_is_upper c

let rec all_safe (s: list nat) : Tot bool (decreases s) =
  match s with
  | [] -> true
  | c :: t -> safe_char c && all_safe t

let rec all_safe_append (a b: list nat)
    : Lemma (ensures all_safe (a @ b) == (all_safe a && all_safe b)) (decreases a) =
  match a with
  | [] -> ()
  | _ :: t -> all_safe_append t b

let pct_safe (b: byte) : Lemma (ensures all_safe (pct b)) = ()

let enc_cp_safe (c: cp)
    : Lemma (ensures all_safe (enc_cp c)) =
  if c < 128 && unreserved c then ()
  else if c < 0x80 then pct_safe c
  else if c < 0x800 then
    (pct_safe (0xC0 + c / 64); pct_safe (0x80 + c % 64);
     all_safe_append (pct (0xC0 + c / 64)) (pct (0x80 + c % 64)))
  else if c < 0x10000 then
    (pct_safe (0xE0 + c / 4096); pct_safe (0x80 + (c / 64) % 64); pct_safe (0x80 + c % 64);
     all_safe_append (pct (0x80 + (c / 64) % 64)) (pct (0x80 + c % 64));
     all_safe_append (pct (0xE0 + c / 4096)) (pct (0x80 + (c / 64) % 64) @ pct (0x80 + c % 64)))
  else
    (pct_safe (0xF0 + c / 262144); pct_safe (0x80 + (c / 4096) % 64);
     pct_safe (0x80 + (c / 64) % 64); pct_safe (0x80 + c % 64);
     all_safe_append (pct (0x80 + (c / 64) % 64)) (pct (0x80 + c % 64));
     all_safe_append (pct (0x80 + (c / 4096) % 64)) (pct (0x80 + (c / 64) % 64) @ pct (0x80 + c % 64));
     all_safe_append (pct (0xF0 + c / 262144))
       (pct (0x80 + (c / 4096) % 64) @ (pct (0x80 + (c / 64) % 64) @ pct (0x80 + c % 64))))

let rec encode_safe (n: name) : Lemma (ensures all_safe (encode n)) (decreases n) =
  match n with
  | [] -> ()
  | c :: t -> encode_safe t; enc_cp_safe c; all_safe_append (enc_cp c) (encode t)

(* No safe character is `/ ? # & < > " \ space` or a control character, so an encoding is one
   path segment and needs no escaping in XML text. *)
let safe_char_is_plain (c: nat)
    : Lemma (requires safe_char c)
            (ensures c <> 47 /\ c <> 63 /\ c <> 35 /\ c <> 38 /\ c <> 60 /\ c <> 62 /\ c <> 34
                     /\ c <> 92 /\ c <> 32 /\ c >= 33 /\ c < 127) = ()

(* a non-empty name has a non-empty encoding *)
let enc_cp_nonempty (c: cp) : Lemma (ensures enc_cp c <> []) = ()

(* ---- paths ---------------------------------------------------------------------------------- *)

let rec has_slash (s: list nat) : Tot bool (decreases s) =
  match s with
  | [] -> false
  | c :: t -> c = 47 || has_slash t

let rec safe_no_slash (s: list nat)
    : Lemma (requires all_safe s) (ensures not (has_slash s)) (decreases s) =
  match s with
  | [] -> ()
  | _ :: t -> safe_no_slash t

(* path.map(encodeURIComponent).join("/") after a leading "/" *)
let rec join (segs: list (list nat)) : Tot (list nat) (decreases segs) =
  match segs with
  | [] -> []
  | [s] -> s
  | s :: t -> s @ (47 :: join t)

let hrefs (p: list name) : list nat =
  47 :: join (map encode p)


(* hrefOf of a collection ends with "/" (paths.ts:25) *)
let hrefs_coll (p: list name) : list nat =
  hrefs p @ (if Nil? p then [] else [47])

(* pathname.slice(base.length).split("/"): the text between slashes *)
let rec split_first (s: list nat) : Tot (list nat & option (list nat)) (decreases s) =
  match s with
  | [] -> ([], None)
  | 47 :: r -> ([], Some r)
  | c :: r ->
    let (seg, rest) = split_first r in
    (c :: seg, rest)

let rec length_split (s: list nat)
    : Lemma (ensures (match snd (split_first s) with
                      | Some r -> length r < length s
                      | None -> true))
            (decreases s) =
  match s with
  | [] -> ()
  | 47 :: _ -> ()
  | _ :: r -> length_split r

let rec split (s: list nat) : Tot (list (list nat)) (decreases (length s)) =
  length_split s;
  match split_first s with
  | (seg, None) -> [seg]
  | (seg, Some r) -> seg :: split r

(* .filter((segment) => segment !== "") *)
let rec drop_empty (l: list (list nat)) : Tot (list (list nat)) (decreases l) =
  match l with
  | [] -> []
  | [] :: t -> drop_empty t
  | s :: t -> s :: drop_empty t

(* names.push(decodeURIComponent(segment)), a URIError giving null *)
let rec decode_all (l: list (list nat)) : Tot (option (list (list nat))) (decreases l) =
  match l with
  | [] -> Some []
  | s :: t ->
    (match decode s, decode_all t with
     | Some d, Some r -> Some (d :: r)
     | _ -> None)

let read_path (s: list nat) : option (list (list nat)) =
  decode_all (drop_empty (split s))

let rec map_name (p: list name) : list (list nat) =
  match p with
  | [] -> []
  | n :: t -> (n <: list nat) :: map_name t

let rec all_nonempty (p: list name) : Tot bool (decreases p) =
  match p with
  | [] -> true
  | n :: t -> Cons? n && all_nonempty t

let rec drop_empty_trailing (l: list (list nat))
    : Lemma (ensures drop_empty (l @ [[]]) == drop_empty l) (decreases l) =
  match l with
  | [] -> ()
  | [] :: t -> drop_empty_trailing t
  | _ :: t -> drop_empty_trailing t

let split_cons (c: nat{c <> 47}) (x: list nat)
    : Lemma (ensures Cons? (split x) /\ split (c :: x) == (c :: hd (split x)) :: tl (split x)) =
  ()

let rec split_prefix (s rest: list nat)
    : Lemma (requires not (has_slash s)) (ensures split (s @ (47 :: rest)) == s :: split rest)
            (decreases s) =
  match s with
  | [] -> ()
  | c :: t -> split_prefix t rest; split_cons c (t @ (47 :: rest))

let rec split_noslash (s: list nat)
    : Lemma (requires not (has_slash s)) (ensures split s == [s]) (decreases s) =
  match s with
  | [] -> ()
  | c :: t -> split_noslash t; split_cons c t

let rec all_slash_free (l: list (list nat)) : Tot bool (decreases l) =
  match l with
  | [] -> true
  | s :: t -> not (has_slash s) && all_slash_free t

(* the segments of a join are the pieces that were joined, empty ones too *)
let rec split_join (segs: list (list nat))
    : Lemma (requires Cons? segs /\ all_slash_free segs)
            (ensures split (join segs) == segs)
            (decreases segs) =
  match segs with
  | [s] -> split_noslash s
  | s :: t ->
    split_join t;
    split_prefix s (join t)

let rec all_safe_no_slash (p: list name)
    : Lemma (ensures all_slash_free (map encode p)) (decreases p) =
  match p with
  | [] -> ()
  | n :: t -> encode_safe n; safe_no_slash (encode n); all_safe_no_slash t

let enc_nonempty (n: name{Cons? n}) : Lemma (ensures Cons? (encode n)) =
  enc_cp_nonempty (hd n)

let rec encodings_nonempty (p: list name)
    : Lemma (requires all_nonempty p) (ensures drop_empty (map encode p) == map encode p)
            (decreases p) =
  match p with
  | [] -> ()
  | n :: t -> enc_nonempty n; encodings_nonempty t

let rec decode_names (p: list name)
    : Lemma (ensures decode_all (map encode p) == Some (map_name p)) (decreases p) =
  match p with
  | [] -> ()
  | n :: t -> decode_encode n; decode_names t

(*
  Round trip: for every path of non-empty names, parseDavPath(hrefOf(path)) is the path again, the
  root included. A name holding `/` would also come back whole, because its encoding has `%2F`;
  the name law refuses it for the stores' sake, not for the href's.
*)
let path_roundtrip (p: list name)
    : Lemma (requires all_nonempty p)
            (ensures read_path (hrefs p) == Some (map_name p)) =
  all_safe_no_slash p;
  encodings_nonempty p;
  decode_names p;
  match p with
  | [] -> ()
  | _ ->
    split_join (map encode p);
    split_prefix [] (join (map encode p))

(* the same for the href of a collection, which ends with "/" *)
let rec join_trailing (segs: list (list nat))
    : Lemma (requires Cons? segs) (ensures join (segs @ [[]]) == join segs @ [47]) (decreases segs) =
  match segs with
  | [s] -> ()
  | _ :: t -> join_trailing t; append_assoc (hd segs) (47 :: join t) [47]

let rec slash_free_trailing (l: list (list nat))
    : Lemma (requires all_slash_free l) (ensures all_slash_free (l @ [[]])) (decreases l) =
  match l with
  | [] -> ()
  | _ :: t -> slash_free_trailing t

let path_roundtrip_coll (p: list name)
    : Lemma (requires all_nonempty p)
            (ensures read_path (hrefs_coll p) == Some (map_name p)) =
  all_safe_no_slash p;
  encodings_nonempty p;
  decode_names p;
  match p with
  | [] -> ()
  | _ ->
    join_trailing (map encode p);
    slash_free_trailing (map encode p);
    split_join (map encode p @ [[]]);
    split_prefix [] (join (map encode p) @ [47]);
    drop_empty_trailing (map encode p)
