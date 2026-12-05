(**
  Models how packages/webdav turns header digits into JS numbers.

    headers.ts parseRange   lines 36-38   `Number(last) < Number(first)` and `Number(first)`
    handler.ts put          lines 524-526 `Number(lengthHeader)` then `Number.isSafeInteger`
    handler.ts parseTimeout lines 267-276 `Number(match[1])` then `lockTimeout` (laws clamp)

  A JS number is an IEEE-754 double, so an integer above 2^53 is rounded to a multiple of 2, then
  4, ... (round half to even). `fl` below is that rounding on [0, 2^54], which is as far as the
  proofs need: every integer from 2^53 on rounds to something >= 2^53, and `fl` is monotone.
  (Number("9007199254740993") is 9007199254740992 in any JS engine; the TS test pins that.)

  Proved:
   1. `fl` is the identity up to 2^53 and monotone.
   2. Content-Length: when `Number.isSafeInteger(Number(digits))` holds the digits were exact, so
      the 2^53 guard in `put` loses nothing.
   3. Timeout: clamping the rounded value to 2^48 - 2 equals clamping the exact value, so the
      precision loss never reaches a lock's lifetime.
   4. Range: `Number(last) < Number(first)` does NOT decide `last < first`. F* exhibits
      first = 2^53 + 1, last = 2^53, where the code reads a valid `from-to` range. The compared
      bytes lie beyond any file, so the effect is a 416 where RFC 9110 §14.1.2 (an invalid
      byte-range-spec: ignore the Range) says 200. Fixed in headers.ts by comparing with BigInt;
      headers.test.ts pins the witness.
*)
module Numbers

open FStar.Mul

let two53 : nat = 9007199254740992

(** Round half to even to a 53-bit significand, for 0 <= n <= 2^54; beyond that, the identity (the
    model only claims `fl n >= 2^53` for n >= 2^53 there, which is what real rounding gives). *)
let fl (n: nat) : nat =
  if n <= two53 then n
  else if n % 2 = 0 then n
  else if n <= 2 * two53 then
    // a tie between n - 1 and n + 1: the one whose significand (m / 2) is even
    (if ((n - 1) / 2) % 2 = 0 then n - 1 else n + 1)
  else n

let fl_identity (n: nat) : Lemma (requires n <= two53) (ensures fl n = n) = ()

(** Monotone: a larger exact value never rounds below a smaller one. *)
let fl_monotone (a: nat) (b: nat) : Lemma (requires a <= b) (ensures fl a <= fl b) = ()

let fl_large (n: nat) : Lemma (requires n >= two53) (ensures fl n >= two53) = ()

(** JS Number.isSafeInteger on a rounded non-negative value. *)
let is_safe (x: nat) : bool = x <= two53 - 1

// 2. Content-Length --------------------------------------------------------------------------

let content_length_exact (n: nat)
  : Lemma (requires is_safe (fl n)) (ensures fl n = n /\ n <= two53 - 1) = ()

// 3. Timeout ---------------------------------------------------------------------------------

let cap : nat = 281474976710654 // 2^48 - 2, `clamp` in packages/laws/src/requests.ts

let clamp (x: nat) : nat = if x < cap then x else cap

let timeout_clamp_exact (n: nat) : Lemma (ensures clamp (fl n) = clamp n) = ()

// 4. Range -----------------------------------------------------------------------------------

(** The test of parseRange: `last` is valid unless `Number(last) < Number(first)`. *)
let code_accepts (first: nat) (last: nat) : bool = not (fl last < fl first)

(** What RFC 9110 §14.1.2 says: valid unless last < first. *)
let rfc_accepts (first: nat) (last: nat) : bool = not (last < first)

(** The code accepts every range the RFC accepts. *)
let range_complete (first: nat) (last: nat)
  : Lemma (requires rfc_accepts first last) (ensures code_accepts first last) = ()

(** It also accepts one the RFC rejects: bytes=9007199254740993-9007199254740992. *)
let range_witness : (p: (nat & nat){code_accepts (fst p) (snd p) /\ not (rfc_accepts (fst p) (snd p))}) =
  (two53 + 1, two53)

(** The only such inputs lie at or above 2^53 (the code is exact below). *)
let range_only_large (first: nat) (last: nat)
  : Lemma (requires code_accepts first last /\ not (rfc_accepts first last))
          (ensures first > two53) = ()
