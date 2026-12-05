(* Models, in F*, the byte arithmetic of file content stored in chunks or in parts:
     packages/storage/src/durable-object.ts  write (l.398-436), read (l.326-363), CHUNK_BYTES (l.38)
     packages/storage/src/r2.ts              partsOf (l.37-58), R2_PART_BYTES (l.10), put (l.112-122)
     packages/storage/src/object-store.ts    MAX_UPLOAD_BYTES (l.52), countBytes (l.308-357)
     packages/storage/src/s3.ts              put through @aws-sdk/lib-storage Upload (l.284), default 5 MiB parts

   The Durable Object's writer and R2's partsOf are one algorithm: fill a buffer of `c` bytes from
   incoming pieces of any size, emit it when it holds exactly `c`, emit the rest at the end if it is
   not empty. `feed` is that loop on a sequence of bytes.

   Proved:
     1. write_chunks: for any split of the body into pieces, the chunks concatenate to the body,
        every chunk but the last holds exactly c bytes, the last holds 1..c, and the body of n bytes
        takes ceil(n/c) chunks (none for an empty body; exactly n/c, with no empty trailing chunk,
        when n is a multiple of c). So the sum of the parts is the size, and chunk `i` starts at
        byte i*c.
     2. read_range: the pull loop of the Durable Object's read, started at chunk floor(start/c),
        returns exactly bytes [start, stop) of the file for every 0 <= start <= stop <= n. This
        includes ranges that start or end on a chunk boundary and ranges inside one chunk.
     3. read_past_end: for stop > n the loop is not total: it returns a short body when the file's
        last chunk is partial and fails with a missing chunk when n is a multiple of c. The adapter
        does not clamp the range, its callers do (resolveRange gives stop <= size).
     4. The constants: a 1 MiB chunk fits in a 2,000,000-byte row; R2's 8 MiB part is above the 5 MiB
        minimum and the largest file takes 640 parts; lib-storage's 5 MiB part takes 1,023, far under
        the 10,000 parts a multipart upload may have.

   Run: fstar.exe Chunks.fst *)
module Chunks

open FStar.List.Tot
module S = FStar.Seq
module L = FStar.List.Tot

type bs = S.seq int

let rec concat (l: list bs) : Tot bs (decreases l) =
  match l with
  | [] -> S.empty
  | x :: xs -> S.append x (concat xs)

let rec all_len (c: nat) (l: list bs) : bool =
  match l with
  | [] -> true
  | x :: xs -> S.length x = c && all_len c xs

let rec concat_length (l: list bs) : Lemma (S.length (concat l) >= 0) =
  match l with
  | [] -> ()
  | _ :: xs -> concat_length xs

let rec concat_append (a b: list bs) : Lemma (concat (a @ b) == S.append (concat a) (concat b)) =
  match a with
  | [] -> S.append_empty_l (concat b)
  | x :: xs ->
    concat_append xs b;
    S.append_assoc x (concat xs) (concat b)

let rec all_len_append (c: nat) (a b: list bs) : Lemma
  (ensures all_len c (a @ b) == (all_len c a && all_len c b)) =
  match a with
  | [] -> ()
  | _ :: xs -> all_len_append c xs b

(* sum of lengths *)
let rec sum_len (l: list bs) : nat =
  match l with
  | [] -> 0
  | x :: xs -> S.length x + sum_len xs

let rec sum_is_length (l: list bs) : Lemma (sum_len l == S.length (concat l)) =
  match l with
  | [] -> ()
  | _ :: xs -> sum_is_length xs

let rec all_len_sum (c: nat) (l: list bs) : Lemma
  (requires all_len c l)
  (ensures sum_len l == (op_Multiply c (length l))) =
  match l with
  | [] -> ()
  | _ :: xs -> all_len_sum c xs

(* ---- 1. the writer ---------------------------------------------------------------------------
   `feed c flushed buf data`: `flushed` are the chunks already stored, `buf` the buffer (length < c).
   Mirrors the `while (offset < value.length)` loop. *)

let rec feed (c: pos) (flushed: list bs) (buf: bs{S.length buf < c}) (data: bs)
  : Tot (list bs * (b: bs{S.length b < c})) (decreases S.length data) =
  if S.length data = 0 then (flushed, buf)
  else begin
    let take = if c - S.length buf < S.length data then c - S.length buf else S.length data in
    let buf' = S.append buf (S.slice data 0 take) in
    let rest = S.slice data take (S.length data) in
    if S.length buf' = c then feed c (flushed @ [buf']) S.empty rest
    else feed c flushed buf' rest
  end

(* the loop keeps the bytes in order, and fills every flushed chunk *)
let rec feed_inv (c: pos) (flushed: list bs) (buf: bs{S.length buf < c}) (data: bs) : Lemma
  (requires all_len c flushed)
  (ensures (let (f, b) = feed c flushed buf data in
            all_len c f /\ S.equal (S.append (concat f) b) (S.append (S.append (concat flushed) buf) data)))
  (decreases S.length data) =
  if S.length data = 0 then ()
  else begin
    let take = if c - S.length buf < S.length data then c - S.length buf else S.length data in
    let buf' = S.append buf (S.slice data 0 take) in
    let rest = S.slice data take (S.length data) in
    S.lemma_split data take;
    if S.length buf' = c then begin
      concat_append flushed [buf'];
      all_len_append c flushed [buf'];
      feed_inv c (flushed @ [buf']) S.empty rest;
      S.append_assoc (concat flushed) buf (S.slice data 0 take);
      S.append_assoc (S.append (concat flushed) buf) (S.slice data 0 take) rest
    end else begin
      feed_inv c flushed buf' rest;
      S.append_assoc (concat flushed) buf (S.slice data 0 take);
      S.append_assoc (S.append (concat flushed) buf) (S.slice data 0 take) rest
    end
  end

let rec feed_all (c: pos) (flushed: list bs) (buf: bs{S.length buf < c}) (pieces: list bs)
  : Tot (list bs * (b: bs{S.length b < c})) (decreases pieces) =
  match pieces with
  | [] -> (flushed, buf)
  | p :: ps -> let (f, b) = feed c flushed buf p in feed_all c f b ps

let rec feed_all_inv (c: pos) (flushed: list bs) (buf: bs{S.length buf < c}) (pieces: list bs) : Lemma
  (requires all_len c flushed)
  (ensures (let (f, b) = feed_all c flushed buf pieces in
            all_len c f /\ S.equal (S.append (concat f) b) (S.append (S.append (concat flushed) buf) (concat pieces))))
  (decreases pieces) =
  match pieces with
  | [] -> ()
  | p :: ps ->
    feed_inv c flushed buf p;
    let (f, b) = feed c flushed buf p in
    feed_all_inv c f b ps;
    S.append_assoc (S.append (concat flushed) buf) p (concat ps)

(* the end of the body: the buffer goes out as the last chunk when it is not empty *)
let chunks_of (c: pos) (pieces: list bs) : list bs =
  let (f, b) = feed_all c [] S.empty pieces in
  if S.length b > 0 then f @ [b] else f

(* every chunk but the last holds c bytes, the last holds 1..c *)
let rec shape (c: pos) (l: list bs) : bool =
  match l with
  | [] -> true
  | [x] -> S.length x >= 1 && S.length x <= c
  | x :: xs -> S.length x = c && shape c xs

let rec all_len_shape (c: pos) (l: list bs) : Lemma
  (requires all_len c l) (ensures shape c l) =
  match l with
  | [] -> ()
  | [_] -> ()
  | _ :: xs -> all_len_shape c xs

let rec shape_snoc (c: pos) (f: list bs) (b: bs) : Lemma
  (requires all_len c f /\ S.length b >= 1 /\ S.length b <= c)
  (ensures shape c (f @ [b])) =
  match f with
  | [] -> ()
  | _ :: xs -> if Nil? xs then () else shape_snoc c xs b

(* ceil(n/c) from n = c*k + r *)
let ceil_split (c: pos) (k: nat) (r: nat{r < c}) : Lemma
  (ensures ((op_Multiply c k) + r + c - 1) / c == (if r > 0 then k + 1 else k)) =
  FStar.Math.Lemmas.lemma_div_plus (r + c - 1) k c;
  if r = 0 then FStar.Math.Lemmas.small_div (c - 1) c
  else begin
    FStar.Math.Lemmas.lemma_div_plus (r - 1) 1 c;
    FStar.Math.Lemmas.small_div (r - 1) c
  end

let write_chunks (c: pos) (pieces: list bs) : Lemma
  (ensures (let chunks = chunks_of c pieces in
            let n = S.length (concat pieces) in
            S.equal (concat chunks) (concat pieces)
            /\ shape c chunks
            /\ length chunks == (n + c - 1) / c
            /\ (n == 0 <==> length chunks == 0)))
  =
  feed_all_inv c [] S.empty pieces;
  let (f, b) = feed_all c [] S.empty pieces in
  all_len_sum c f;
  sum_is_length f;
  all_len_shape c f;
  let n = S.length (concat pieces) in
  assert_norm (concat [] == S.empty);
  S.append_empty_l (concat pieces);
  S.append_empty_r (concat f);
  S.lemma_len_append (concat f) b;
  assert (S.length (concat f) + S.length b == n);
  assert (op_Multiply c (length f) + S.length b == n);
  ceil_split c (length f) (S.length b);
  S.append_empty_l (S.empty #int);
  S.lemma_eq_elim (S.append (concat f) b) (concat pieces);
  if S.length b > 0 then begin
    concat_append f [b];
    all_len_append c f [b];
    shape_snoc c f b;
    FStar.List.Tot.Properties.append_length f [b];
    S.append_empty_r b
  end else begin
    S.lemma_eq_elim b (S.empty #int);
    S.append_empty_r (concat f)
  end

(* ---- 2. the reader ---------------------------------------------------------------------------
   `read` pulls chunk `idx` while `idx * c < stop`, takes bytes [max 0 (start - idx*c),
   min len (stop - idx*c)) of it, and fails when the chunk is missing. None is that failure. *)

let rec nth_chunk (l: list bs) (i: nat) : option bs =
  match l with
  | [] -> None
  | x :: xs -> if i = 0 then Some x else nth_chunk xs (i - 1)

let max (a b: int) : int = if a > b then a else b
let min (a b: int) : int = if a < b then a else b
let mul (a b: int) : int = op_Multiply a b

let rec pull (c: pos) (chunks: list bs) (start stop: nat) (idx: nat)
  : Tot (option bs) (decreases (if mul idx c >= stop then 0 else stop - mul idx c)) =
  if mul idx c >= stop then Some S.empty
  else
    match nth_chunk chunks idx with
    | None -> None
    | Some bytes ->
      let off = mul idx c in
      let from = max 0 (start - off) in
      let to = min (S.length bytes) (stop - off) in
      let piece = if from <= to then S.slice bytes from to else S.empty in
      (match pull c chunks start stop (idx + 1) with
       | None -> None
       | Some rest -> Some (S.append piece rest))

(* the canonical chunks of a file: chunk i is bytes [i*c, min n (i*c + c)) *)
let rec canon (c: pos) (content: bs) : Tot (list bs) (decreases S.length content) =
  if S.length content = 0 then []
  else
    let k = min c (S.length content) in
    S.slice content 0 k :: canon c (S.slice content k (S.length content))

let slice_join (s: bs) (a b d: nat) : Lemma
  (requires a <= b /\ b <= d /\ d <= S.length s)
  (ensures S.equal (S.append (S.slice s a b) (S.slice s b d)) (S.slice s a d)) = ()

(* the writer's chunks are the canonical ones: their shape and concatenation determine them *)
let rec shape_unique (c: pos) (l: list bs) : Lemma
  (requires shape c l)
  (ensures l == canon c (concat l))
  (decreases l) =
  match l with
  | [] -> ()
  | [x] ->
    S.append_empty_r x;
    S.lemma_eq_elim (S.slice x 0 (S.length x)) x;
    S.lemma_eq_elim (S.slice x (S.length x) (S.length x)) (S.empty #int)
  | x :: (y :: ys) ->
    shape_unique c (y :: ys);
    let rest = concat (y :: ys) in
    S.lemma_eq_elim (S.slice (S.append x rest) 0 c) x;
    S.lemma_eq_elim (S.slice (S.append x rest) c (S.length x + S.length rest)) rest

let rec nth_canon (c: pos) (content: bs) (idx: nat) : Lemma
  (requires mul idx c < S.length content)
  (ensures (let n = S.length content in
            match nth_chunk (canon c content) idx with
            | None -> False
            | Some ch -> S.equal ch (S.slice content (mul idx c) (min n (mul idx c + c)))))
  (decreases idx) =
  let n = S.length content in
  let k = min c n in
  if idx = 0 then ()
  else begin
    FStar.Math.Lemmas.distributivity_sub_left idx 1 c;
    nth_canon c (S.slice content k n) (idx - 1)
  end

(* The loop, from any chunk `idx` at or before the one holding `start`, returns the bytes of
   [max start (idx*c), stop) (or nothing once idx*c >= stop). *)
let rec pull_correct (c: pos) (content: bs) (start stop: nat) (idx: nat) : Lemma
  (requires start <= stop /\ stop <= S.length content /\ start < mul (idx + 1) c)
  (ensures (match pull c (canon c content) start stop idx with
            | None -> False
            | Some r ->
              let lo = max start (mul idx c) in
              S.equal r (if lo >= stop then S.empty else S.slice content lo stop)))
  (decreases (if mul idx c >= stop then 0 else stop - mul idx c)) =
  FStar.Math.Lemmas.distributivity_add_left idx 1 c;
  FStar.Math.Lemmas.distributivity_add_left (idx + 1) 1 c;
  if mul idx c >= stop then ()
  else begin
    nth_canon c content idx;
    pull_correct c content start stop (idx + 1);
    let off = mul idx c in
    let lo = max start off in
    let hi = min stop (off + c) in
    (match nth_chunk (canon c content) idx with
     | Some ch ->
       let from = max 0 (start - off) in
       let to = min (S.length ch) (stop - off) in
       assert (S.length ch == min (S.length content) (off + c) - off);
       S.slice_slice content off (min (S.length content) (off + c)) from to;
       if (off + c >= stop) then S.append_empty_r (S.slice content lo stop)
       else slice_join content lo (off + c) stop)
  end

let read_range (c: pos) (content: bs) (start stop: nat) : Lemma
  (requires start <= stop /\ stop <= S.length content)
  (ensures (match pull c (canon c content) start stop (start / c) with
            | None -> False
            | Some r -> S.equal r (S.slice content start stop))) =
  FStar.Math.Lemmas.euclidean_division_definition start c;
  FStar.Math.Lemmas.lemma_div_mod start c;
  FStar.Math.Lemmas.distributivity_add_left (start / c) 1 c;
  pull_correct c content start stop (start / c)

(* The writer's chunks are the canonical chunks of the body, so `read_range` applies to what
   `write` stored. *)
let write_then_read (c: pos) (pieces: list bs) (start stop: nat) : Lemma
  (requires start <= stop /\ stop <= S.length (concat pieces))
  (ensures (match pull c (chunks_of c pieces) start stop (start / c) with
            | None -> False
            | Some r -> S.equal r (S.slice (concat pieces) start stop))) =
  write_chunks c pieces;
  shape_unique c (chunks_of c pieces);
  S.lemma_eq_elim (concat (chunks_of c pieces)) (concat pieces);
  read_range c (concat pieces) start stop

(* ---- 3. a range past the end ----------------------------------------------------------------- *)

(* c = 2: a file of 3 bytes (a partial last chunk) answers a range to 4 with a short body, and a
   file of 2 bytes (exactly one chunk) answers a range to 3 with the failure. *)
let past_end_short () : Lemma
  (match pull 2 (canon 2 (S.seq_of_list [1; 2; 3])) 0 4 0 with
   | Some r -> S.length r == 3
   | None -> False) =
  assert_norm (match pull 2 (canon 2 (S.seq_of_list [1; 2; 3])) 0 4 0 with
               | Some r -> S.length r == 3
               | None -> False)

let past_end_fails () : Lemma
  (pull 2 (canon 2 (S.seq_of_list [1; 2])) 0 3 0 == None) =
  assert_norm (pull 2 (canon 2 (S.seq_of_list [1; 2])) 0 3 0 == None)

(* ---- 4. the constants ------------------------------------------------------------------------ *)

let chunk_bytes = 1048576                           (* CHUNK_BYTES = 1024 * 1024 *)
let row_limit = 2000000                           (* what one SQLite row of a Durable Object may hold: 2 MB *)
let r2_part = 8388608                               (* R2_PART_BYTES = 8 * 1024 * 1024 *)
let s3_part = 5242880                               (* lib-storage default partSize and the S3 minimum, 5 MiB *)
let max_upload = 5363466240                         (* MAX_UPLOAD_BYTES = 5 * 1024^3 - 5 * 1024^2 *)
let five_gib = 5368709120
let max_parts = 10000

let ceil_div (n: nat) (p: pos) : nat = (n + p - 1) / p

let constants () : Lemma
  (chunk_bytes < row_limit
   /\ r2_part >= s3_part
   /\ ceil_div max_upload r2_part == 640
   /\ ceil_div max_upload s3_part == 1023
   /\ ceil_div max_upload r2_part <= max_parts
   /\ ceil_div max_upload s3_part <= max_parts
   /\ max_upload < five_gib) =
  assert_norm (chunk_bytes < row_limit);
  assert_norm (ceil_div max_upload r2_part == 640);
  assert_norm (ceil_div max_upload s3_part == 1023);
  assert_norm (max_upload < five_gib)
