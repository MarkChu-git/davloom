(**
  Models the entity-tag handling of packages/webdav.

    headers.ts parseEntityTags lines 49-70: the scanner for If-Match / If-None-Match
    handler.ts tagMatches      lines 119-121: `tags === "*" || tags.some(t => t.tag === etag && (weak || !t.weak))`
    handler.ts preconditions   lines 281-293: `tags(name, weak)`; If-Match uses weak=false, If-None-Match weak=true
    handler.ts evaluateIf      line  428:     `condition.value.replace(/^W\//, "") === quoteTag(entry.etag)`

  The entity tags of Davloom are all strong (the server never sends `W/`), so the current tag of a
  resource is `strong e`.

  Proved:
   1. `tag_matches` is RFC 9110 §8.8.3.2: strong comparison (both tags strong and opaque tags
      equal) for If-Match and weak comparison (opaque tags equal) for If-None-Match, and `*`
      matches any current tag. The matrix of §8.8.3.2 is checked cell by cell.
   2. The scanner terminates, and each pass consumes at least two characters when it finds a tag,
      so the `for (;;)` of parseEntityTags cannot loop.
   3. FINDING (not a proof): the If header's rule on line 428 is weak comparison by text, not the
      strong comparison RFC 4918 §10.4 and RFC 9110 §8.8.3.2 give an entity tag in a condition. F*
      shows `[W/"x"]` matches the current strong tag `"x"`. This is pinned deliberately by
      answers.test.ts "matches a weak tag in a condition by its text", so it is reported, not
      changed.
*)
module EntityTags

open FStar.List.Tot

type etag = { weak: bool; tag: nat } // `tag` stands for the opaque text between the quotes

// ---- 1. Comparison (RFC 9110 §8.8.3.2) --------------------------------------------------------

(** The strong comparison function: neither is weak and the opaque tags are equal. *)
let strong_cmp (a: etag) (b: etag) : bool = not a.weak && not b.weak && a.tag = b.tag

(** The weak comparison function: the opaque tags are equal, whatever either one's weakness. *)
let weak_cmp (a: etag) (b: etag) : bool = a.tag = b.tag

(** handler.ts tagMatches for a list of tags and the current (strong) tag. *)
let tag_matches (tags: list etag) (current: nat) (weak: bool) : bool =
  existsb (fun (t: etag) -> t.tag = current && (weak || not t.weak)) tags

let rec existsb_ext (f: etag -> bool) (g: etag -> bool) (l: list etag)
  : Lemma (requires forall (x: etag). f x = g x) (ensures existsb f l = existsb g l) =
  match l with | [] -> () | _ :: r -> existsb_ext f g r

let tag_matches_is_rfc (tags: list etag) (current: nat) (weak: bool)
  : Lemma (ensures tag_matches tags current weak
                   = existsb (fun (t: etag) ->
                       if weak then weak_cmp t ({ weak = false; tag = current })
                       else strong_cmp t ({ weak = false; tag = current })) tags) =
  existsb_ext (fun (t: etag) -> t.tag = current && (weak || not t.weak))
              (fun (t: etag) ->
                 if weak then weak_cmp t ({ weak = false; tag = current })
                 else strong_cmp t ({ weak = false; tag = current })) tags

// The four cells of the matrix of §8.8.3.2, for W/"1" and "1" against W/"1" and "1" and "2".
let _ = assert_norm (strong_cmp { weak = true; tag = 1 } { weak = true; tag = 1 } = false)
let _ = assert_norm (weak_cmp { weak = true; tag = 1 } { weak = true; tag = 1 } = true)
let _ = assert_norm (strong_cmp { weak = true; tag = 1 } { weak = false; tag = 1 } = false)
let _ = assert_norm (weak_cmp { weak = true; tag = 1 } { weak = false; tag = 1 } = true)
let _ = assert_norm (strong_cmp { weak = false; tag = 1 } { weak = false; tag = 1 } = true)
let _ = assert_norm (weak_cmp { weak = false; tag = 1 } { weak = false; tag = 2 } = false)

(** A weak If-Match tag never matches a strong current tag; the same tag in If-None-Match does. *)
let weak_tag_asymmetry (n: nat)
  : Lemma (ensures tag_matches [{ weak = true; tag = n }] n false = false
                /\ tag_matches [{ weak = true; tag = n }] n true = true) = ()

// ---- 3. The If header's condition (finding) ---------------------------------------------------

(** handler.ts line 428: the `W/` is stripped, then the text is compared with the current tag. *)
let if_condition (t: etag) (current: nat) : bool = t.tag = current

(** Strong comparison against the current strong tag. *)
let if_condition_rfc (t: etag) (current: nat) : bool = strong_cmp t ({ weak = false; tag = current })

let if_condition_deviates : (t: etag & current: nat{if_condition t current <> if_condition_rfc t current}) =
  (| { weak = true; tag = 7 }, 7 |)

/// The deviation is exactly the weak tags, and nothing else.
let if_condition_only_weak (t: etag) (current: nat)
  : Lemma (ensures (if_condition t current <> if_condition_rfc t current) = (t.weak && t.tag = current)) = ()

// ---- 2. The scanner terminates ----------------------------------------------------------------

type ch = | Dq | Comma | Slash | WCh | Star | Ows | Ws2 | Oth // Ows: SP, HTAB; Ws2: other JS \s

let js_space (c: ch) : bool = Ows? c || Ws2? c

let rec skip (p: ch -> bool) (l: list ch) : Tot (r: list ch{length r <= length l}) (decreases l) =
  match l with | [] -> l | c :: r -> if p c then skip p r else l

let rec until_dq (l: list ch) : Tot (option (list ch & list ch)) (decreases l) =
  match l with
  | [] -> None
  | Dq :: r -> Some ([], r)
  | c :: r -> (match until_dq r with | Some (a, b) -> Some (c :: a, b) | None -> None)

// The sticky regex of parseEntityTags at the head of `l`: an optional W/, a quote, the characters
// up to the next quote, and that quote. It gives the tag's weakness, its characters and the rest.
let match_tag (l: list ch) : option (bool & list ch & list ch) =
  match l with
  | WCh :: Slash :: Dq :: r -> (match until_dq r with | Some (a, b) -> Some (true, a, b) | None -> None)
  | Dq :: r -> (match until_dq r with | Some (a, b) -> Some (false, a, b) | None -> None)
  | _ -> None

let rec until_dq_shrinks (l: list ch)
  : Lemma (ensures (match until_dq l with
                    | Some (a, b) -> length b < length l /\ length l = length a + length b + 1
                    | None -> True)) (decreases l) =
  match l with | [] -> () | Dq :: _ -> () | _ :: r -> until_dq_shrinks r

(** A match consumes at least the two quotes. *)
let match_tag_progress (l: list ch)
  : Lemma (ensures (match match_tag l with
                    | Some (_, _, rest) -> length rest <= length l - 2
                    | None -> True)) =
  match l with
  | WCh :: Slash :: Dq :: r -> until_dq_shrinks r
  | Dq :: r -> until_dq_shrinks r
  | _ -> ()

(** parseEntityTags's loop on the characters after the trimmed `*` check; the count is the
    scanner's tag list. [None] is `null`. *)
let rec scan (l: list ch) (acc: list (bool & list ch)) : Tot (option (list (bool & list ch))) (decreases (length l)) =
  let l1 = skip (fun c -> js_space c || Comma? c) l in
  match l1 with
  | [] -> if Nil? acc then None else Some acc
  | _ ->
    (match match_tag l1 with
     | None -> None
     | Some (w, a, rest) ->
       match_tag_progress l1;
       let l2 = skip js_space rest in
       (match l2 with
        | [] -> scan l2 (acc @ [(w, a)])
        | Comma :: _ -> scan l2 (acc @ [(w, a)])
        | _ -> None))

(** Accepted input has at least one tag. *)
let rec scan_nonempty (l: list ch) (acc: list (bool & list ch))
  : Lemma (ensures (match scan l acc with | Some r -> Cons? r | None -> True)) (decreases (length l)) =
  let l1 = skip (fun c -> js_space c || Comma? c) l in
  match l1 with
  | [] -> ()
  | _ ->
    (match match_tag l1 with
     | None -> ()
     | Some (w, a, rest) ->
       match_tag_progress l1;
       let l2 = skip js_space rest in
       (match l2 with
        | [] -> ()
        | Comma :: _ -> scan_nonempty l2 (acc @ [(w, a)])
        | _ -> ()))

// ---- Sanity: the cases of entity-tags-cases.ts, in the model's alphabet ----------------------

let _ = assert_norm (scan [Dq; Oth; Dq] [] = Some [(false, [Oth])])
let _ = assert_norm (scan [WCh; Slash; Dq; Dq] [] = Some [(true, [])])
let _ = assert_norm (scan [WCh; Dq; Dq] [] = None) // `W"x"` has no slash
let _ = assert_norm (scan [Dq; Dq; Dq; Dq] [] = None) // `"""" ` two tags without a comma
let _ = assert_norm (scan [Comma; Ows; Comma] [] = None) // only empty elements
let _ = assert_norm (scan [Dq; Comma; Oth; Dq; Comma; Dq; Dq] [] = Some [(false, [Comma; Oth]); (false, [])])
let _ = assert_norm (scan [Dq; Dq; Ws2; Comma; Dq; Dq] [] = Some [(false, []); (false, [])])
