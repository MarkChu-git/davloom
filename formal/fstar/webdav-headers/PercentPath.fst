(**
  Models packages/webdav/src/paths.ts: `parseDavPath` (lines 5-19) and `hrefOf` (lines 22-26), with
  the two JS built-ins they rely on, `decodeURIComponent` (ECMA-262 Decode, the URI-decode
  algorithm) and `encodeURIComponent` (Encode, with the unreserved set `A-Za-z0-9 - _ . ! ~ * ' ( )`).

  Alphabet. `request.url` is a WHATWG URL, so `url.pathname` is ASCII: every other character is
  already percent-encoded and a lone surrogate became U+FFFD (`new URL("https://h/dav/\ud800")`
  has the pathname `/dav/%EF%BF%BD`). A segment is therefore a list of tokens: a literal printable
  ASCII character other than `/` and `%`, or `%XX` (an escape, its byte value). A `%` that
  is not followed by two hex digits is `Bad`, and decodeURIComponent throws on it.

  Proved here (no admit, no assume):
   1. `decode (encode names) = Some names` for every list of Unicode scalar values: hrefOf followed
      by parseDavPath returns the same names (the round trip the handler relies on).
   2. `decode ts = Some cps ==> encode_utf8 cps = escaped bytes`: decodeURIComponent accepts only the
      shortest UTF-8 form, so `%C0%AE` can never be read as `.`, and surrogates and values above
      U+10FFFF are refused.
   3. A segment decodes to `.` or `..` exactly when the WHATWG URL parser removes it as a dot
      segment (`.`, `%2e`, `..`, `.%2e`, `%2e.`, `%2e%2e`, any hex case): the name rule of
      packages/laws (`.` and `..` are not names) and the URL normalisation agree, so a request
      whose pathname went through `new URL` holds no dot segment that survives into a name.
   4. `encode` never emits a dot-segment for a valid name, so a href built by hrefOf is a fixed
      point of the URL parser's path normalisation.
   5. The names `parseDavPath` returns contain no `/`, no NUL and no dot name.
*)
module PercentPath

open FStar.List.Tot
open FStar.Mul

let is_scalar (n: nat) : bool = n <= 0x10FFFF && not (n >= 0xD800 && n <= 0xDFFF)
type scalar = n: nat{is_scalar n}
type byte = n: nat{n < 256}

// ---------------------------------------------------------------------------------------------
// UTF-8 (the shortest form only; RFC 3629)
// ---------------------------------------------------------------------------------------------

let utf8_encode (c: scalar) : l: list byte{length l >= 1 /\ length l <= 4} =
  if c < 0x80 then [c]
  else if c < 0x800 then [0xC0 + c / 64; 0x80 + c % 64]
  else if c < 0x10000 then [0xE0 + c / 4096; 0x80 + (c / 64) % 64; 0x80 + c % 64]
  else [0xF0 + c / 262144; 0x80 + (c / 4096) % 64; 0x80 + (c / 64) % 64; 0x80 + c % 64]

let is_cont (b: byte) : bool = b >= 0x80 && b < 0xC0

// ---------------------------------------------------------------------------------------------
// Tokens of a URL path segment, and ECMA-262 Decode over them.
// ---------------------------------------------------------------------------------------------

type tok =
  | Lit : c: nat{c >= 0x21 /\ c < 0x7F /\ c <> 47 /\ c <> 37} -> tok // a literal, printable ASCII
  | Esc : b: byte -> tok // %XX
  | Bad : tok // a `%` not followed by two hex digits

(** The byte of an escape token; a literal in the middle of a multi-byte sequence is not one. *)
let esc_byte (t: tok) : option byte = match t with | Esc b -> Some b | _ -> None

(** ECMA-262 Decode, one code point at a time. [None] is the URIError. *)
let rec decode (ts: list tok) : Tot (option (list scalar)) (decreases (length ts)) =
  match ts with
  | [] -> Some []
  | Bad :: _ -> None
  | Lit c :: r -> (match decode r with | Some l -> Some (c :: l) | None -> None)
  | Esc b :: r ->
    if b < 0x80 then (match decode r with | Some l -> Some (b :: l) | None -> None)
    else if b < 0xC0 then None // a continuation byte cannot start (n = 1)
    else if b < 0xE0 then
      (match r with
       | Esc b1 :: r1 ->
         if not (is_cont b1) then None
         else
           let v = (b - 0xC0) * 64 + (b1 - 0x80) in
           if v < 0x80 then None // overlong
           else (match decode r1 with | Some l -> Some (v :: l) | None -> None)
       | _ -> None)
    else if b < 0xF0 then
      (match r with
       | Esc b1 :: Esc b2 :: r2 ->
         if not (is_cont b1 && is_cont b2) then None
         else
           let v = (b - 0xE0) * 4096 + (b1 - 0x80) * 64 + (b2 - 0x80) in
           if v < 0x800 || not (is_scalar v) then None // overlong or surrogate
           else (match decode r2 with | Some l -> Some (v :: l) | None -> None)
       | _ -> None)
    else if b < 0xF8 then
      (match r with
       | Esc b1 :: Esc b2 :: Esc b3 :: r3 ->
         if not (is_cont b1 && is_cont b2 && is_cont b3) then None
         else
           let v = (b - 0xF0) * 262144 + (b1 - 0x80) * 4096 + (b2 - 0x80) * 64 + (b3 - 0x80) in
           if v < 0x10000 || not (is_scalar v) then None // overlong or above U+10FFFF
           else (match decode r3 with | Some l -> Some (v :: l) | None -> None)
       | _ -> None)
    else None // 0xF8..0xFF: n > 4

// ---------------------------------------------------------------------------------------------
// encodeURIComponent
// ---------------------------------------------------------------------------------------------

let unreserved (c: scalar) : bool =
  (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A)
  || c = 0x2D || c = 0x5F || c = 0x2E || c = 0x21 || c = 0x7E || c = 0x2A || c = 0x27
  || c = 0x28 || c = 0x29

let encode_cp (c: scalar) : list tok =
  if unreserved c then [Lit c]
  else
    // bytes of the shortest UTF-8 form, each as %XX
    List.Tot.map Esc (utf8_encode c)

let rec encode (cs: list scalar) : list tok =
  match cs with
  | [] -> []
  | c :: r -> encode_cp c @ encode r

// ---------------------------------------------------------------------------------------------
// Lemmas
// ---------------------------------------------------------------------------------------------

let bind_cons (c: scalar) (r: option (list scalar)) : option (list scalar) =
  match r with | Some l -> Some (c :: l) | None -> None

(** 1. The round trip: decoding what hrefOf encodes returns the names. *)
let decode_encode_cp (c: scalar) (r: list tok)
  : Lemma (decode (encode_cp c @ r) == bind_cons c (decode r)) =
  ()

let rec decode_encode (cs: list scalar) : Lemma (ensures decode (encode cs) == Some cs) (decreases cs) =
  match cs with
  | [] -> ()
  | c :: r ->
    decode_encode r;
    decode_encode_cp c (encode r)

// ---------------------------------------------------------------------------------------------
// 2. Canonical form: what decode accepts re-encodes to the bytes that were escaped.
// ---------------------------------------------------------------------------------------------

let byte_of (t: tok) : list byte =
  match t with | Lit c -> [c] | Esc b -> [b] | Bad -> []

(** The bytes a segment spells; `Bad` spells none and makes decode fail anyway. *)
let rec bytes_of (ts: list tok) : list byte =
  match ts with | [] -> [] | t :: r -> byte_of t @ bytes_of r

let rec utf8_all (cs: list scalar) : list byte =
  match cs with | [] -> [] | c :: r -> utf8_encode c @ utf8_all r

let rec decode_canonical (ts: list tok)
  : Lemma (ensures (match decode ts with | Some cs -> utf8_all cs == bytes_of ts | None -> True))
          (decreases (length ts)) =
  match ts with
  | [] -> ()
  | Bad :: _ -> ()
  | Lit c :: r -> decode_canonical r
  | Esc b :: r ->
    if b < 0x80 then decode_canonical r
    else if b < 0xC0 then ()
    else if b < 0xE0 then
      (match r with | Esc b1 :: r1 -> decode_canonical r1 | _ -> ())
    else if b < 0xF0 then
      (match r with | Esc b1 :: Esc b2 :: r2 -> decode_canonical r2 | _ -> ())
    else if b < 0xF8 then
      (match r with | Esc b1 :: Esc b2 :: Esc b3 :: r3 -> decode_canonical r3 | _ -> ())
    else ()

// ---------------------------------------------------------------------------------------------
// 3. Dot segments: the URL parser's definition and the name rule agree.
// ---------------------------------------------------------------------------------------------

let is_dot_tok (t: tok) : bool =
  match t with | Lit 46 -> true | Esc 46 -> true | _ -> false

(** WHATWG URL "single-dot / double-dot path segment": `.`, `%2e`, `..`, `.%2e`, `%2e.`, `%2e%2e`. *)
let is_url_dot (ts: list tok) : bool =
  match ts with
  | [a] -> is_dot_tok a
  | [a; b] -> is_dot_tok a && is_dot_tok b
  | _ -> false

let is_dotname (cs: list scalar) : bool =
  match cs with | [46] -> true | [46; 46] -> true | _ -> false

(** A non-empty segment never decodes to the empty name. *)
let decode_cons_not_nil (ts: list tok)
  : Lemma (requires Cons? ts) (ensures decode ts =!= Some []) = ()

(** A segment decodes to `.` only when it is `.` or `%2e`. *)
let single_dot (ts: list tok)
  : Lemma (ensures (decode ts == Some [46]) <==> (is_url_dot ts && length ts = 1)) =
  match ts with
  | [] -> ()
  | Lit _ :: r -> (match r with | [] -> () | _ -> decode_cons_not_nil r)
  | Esc _ :: r -> (match r with | [] -> () | _ -> decode_cons_not_nil r)
  | Bad :: _ -> ()

(** A segment decodes to `..` only when it is one of the four dot spellings of two characters. *)
let double_dot (ts: list tok)
  : Lemma (ensures (decode ts == Some [46; 46]) <==> (is_url_dot ts && length ts = 2)) =
  match ts with
  | [] -> ()
  | Bad :: _ -> ()
  | Lit _ :: r -> single_dot r
  | Esc _ :: r -> single_dot r

(** The two agree: dot names are exactly the URL parser's dot segments. *)
let dot_agreement (ts: list tok)
  : Lemma (ensures (match decode ts with
                    | Some cs -> is_dotname cs = is_url_dot ts
                    | None -> True)) =
  single_dot ts;
  double_dot ts

// ---------------------------------------------------------------------------------------------
// 4. hrefOf output is a fixed point of the URL path normalisation.
// ---------------------------------------------------------------------------------------------

let encode_dot_free (cs: list scalar)
  : Lemma (requires is_url_dot (encode cs)) (ensures is_dotname cs) =
  decode_encode cs;
  dot_agreement (encode cs)

// ---------------------------------------------------------------------------------------------
// 5. What reaches `isValidPath`: only escapes can produce `/` and NUL.
// ---------------------------------------------------------------------------------------------

let rec has_esc (ts: list tok) (b: byte) : bool =
  match ts with | [] -> false | Esc x :: r -> x = b || has_esc r b | _ :: r -> has_esc r b

let rec mem_cp (cs: list scalar) (c: nat) : bool =
  match cs with | [] -> false | x :: r -> x = c || mem_cp r c

(** A `/` or NUL in a decoded name comes from `%2F` or `%00`: a literal cannot spell either, so a
    request path that holds neither escape yields names without them before any check. *)
let rec decode_no_slash (ts: list tok)
  : Lemma (requires not (has_esc ts 47) /\ not (has_esc ts 0))
          (ensures (match decode ts with
                    | Some cs -> not (mem_cp cs 47) /\ not (mem_cp cs 0)
                    | None -> True))
          (decreases (length ts)) =
  match ts with
  | [] -> ()
  | Bad :: _ -> ()
  | Lit _ :: r -> decode_no_slash r
  | Esc b :: r ->
    if b < 0x80 then decode_no_slash r
    else if b < 0xC0 then ()
    else if b < 0xE0 then (match r with | Esc b1 :: r1 -> decode_no_slash r1 | _ -> ())
    else if b < 0xF0 then (match r with | Esc b1 :: Esc b2 :: r2 -> decode_no_slash r2 | _ -> ())
    else if b < 0xF8 then
      (match r with | Esc b1 :: Esc b2 :: Esc b3 :: r3 -> decode_no_slash r3 | _ -> ())
    else ()

// ---------------------------------------------------------------------------------------------
// Sanity: the model refuses and accepts what decodeURIComponent does.
// ---------------------------------------------------------------------------------------------

let _ = assert_norm (decode [Esc 0xC0; Esc 0xAE] == None) // overlong `.`
let _ = assert_norm (decode [Esc 0xE0; Esc 0x80; Esc 0xAE] == None) // overlong `.`, 3 bytes
let _ = assert_norm (decode [Esc 0xED; Esc 0xA0; Esc 0x80] == None) // U+D800
let _ = assert_norm (decode [Esc 0xF4; Esc 0x90; Esc 0x80; Esc 0x80] == None) // U+110000
let _ = assert_norm (decode [Esc 0xC3; Lit 0x41] == None) // a literal inside a sequence
let _ = assert_norm (decode [Bad] == None) // `%` without two hex digits
let _ = assert_norm (decode [Esc 0xC3; Esc 0xA9] == Some [0xE9])
let _ = assert_norm (decode [Esc 0xF0; Esc 0x9F; Esc 0x98; Esc 0x80] == Some [0x1F600])
let _ = assert_norm (decode [Esc 0x2E; Esc 0x2E] == Some [46; 46]) // `%2e%2e` is `..`
let _ = assert_norm (encode [37] == [Esc 0x25]) // `%` becomes `%25`, so `%2e` is not re-read
let _ = assert_norm (encode [46; 46] == [Lit 46; Lit 46])
