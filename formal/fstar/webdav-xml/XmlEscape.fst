(*
  Models packages/webdav/src/xml.ts as it was before the fix (`git show main:packages/webdav/src/xml.ts`):

    escapeText      (xml.ts:108)   text.replace(/[&<>]/g, ...)            -> esc_text
    escapeAttribute (xml.ts:111)   escapeText, then " \r \n \t as char refs -> esc_attr
    its uses: <D:displayname> (handler.ts:194), a dead property's text and a lock owner's text
    (serializeElement, xml.ts:158; handler.ts:869)

  and the reader at the other end, the XML 1.0 rules for character data and attribute values
  (`parse`). The fix in xml.ts is esc_text2 after sanitize.

  A JavaScript string is a sequence of UTF-16 code units, so a string here is a list of units. The
  regex has no `u` flag, so it works on units and leaves a surrogate pair alone.

  What is proved
    esc_text_ok        escapeText round-trips every string of XML characters that has no CR
    esc_text_iff       the text parses exactly when it holds only XML characters (a document that
                       holds a name is well-formed iff the name is made of XML characters)
    esc_text_cr        FINDING: a CR comes back as LF, alone or before an LF
    esc_text_illegal   FINDING: U+0001, U+FFFE, U+FFFF or a lone surrogate makes the text unparseable
    esc_attr_shipped_ok  escapeAttribute round-trips every string of XML characters, CR included
    esc_text2_total    the fixed escapeText gives parseable text for every string at all
    esc_text2_legal    ... and gives back exactly the string when it is made of XML characters
*)
module XmlEscape

#set-options "--split_queries always"

open FStar.List.Tot
open FStar.Mul

type unit16 = n: nat{n < 65536}
type str = list unit16

let is_hi (c: nat) = 0xD800 <= c && c <= 0xDBFF
let is_lo (c: nat) = 0xDC00 <= c && c <= 0xDFFF

(* XML 1.0 (5th ed.) production Char, for a BMP unit *)
let bmp_ok (c: nat) =
  c = 9 || c = 10 || c = 13 || (0x20 <= c && c <= 0xD7FF) || (0xE000 <= c && c <= 0xFFFD)

(* A UTF-16 string holds only XML characters: a surrogate only as a well-formed pair. *)
let rec chars_ok (s: str) : Tot bool (decreases s) =
  match s with
  | [] -> true
  | h :: t ->
    if is_hi h then
      (match t with
       | l :: t' -> is_lo l && chars_ok t'
       | [] -> false)
    else if is_lo h then false
    else bmp_ok h && chars_ok t

(* code points that a character reference may name *)
let cp_ok (v: nat) =
  v = 9 || v = 10 || v = 13 || (0x20 <= v && v <= 0xD7FF) || (0xE000 <= v && v <= 0xFFFD)
  || (0x10000 <= v && v <= 0x10FFFF)

let cp_units (v: nat{cp_ok v}) : str =
  if v < 0x10000 then [v]
  else
    let w = v - 0x10000 in
    [0xD800 + w / 1024; 0xDC00 + w % 1024]

(* ---- the reader -------------------------------------------------------------------------- *)

(* digits of `&#ddd;` after the first digit; returns the value and the rest after `;` *)
let rec dec_ref (acc: nat) (s: str) : Tot (option (nat & (r: str{length r < length s}))) (decreases s) =
  match s with
  | 59 :: r -> Some (acc, r)
  | d :: r ->
    if 48 <= d && d <= 57 then
      (match dec_ref (acc * 10 + (d - 48)) r with
       | Some (v, r') -> Some (v, r')
       | None -> None)
    else None
  | [] -> None

let is_digit (d: nat) = 48 <= d && d <= 57

let cons_ (c: unit16) (r: option str) : option str =
  match r with
  | Some x -> Some (c :: x)
  | None -> None

let append_ (a: str) (r: option str) : option str =
  match r with
  | Some x -> Some (a @ x)
  | None -> None

(*
  Content of an element (attr = false) or of a quoted attribute value (attr = true), as XML 1.0 and
  Namespaces read it: the five predefined entities, decimal character references, end-of-line
  normalization (CR LF and CR become LF), attribute-value normalization (tab, LF, CR become one
  space each after that), `<` refused, a lone `&` refused, `]]>` refused in content, a raw `"`
  ends an attribute value so it is refused inside one.
*)
let rec parse (attr: bool) (s: str) : Tot (option str) (decreases (length s)) =
  match s with
  | [] -> Some []
  | 60 :: _ -> None
  | 34 :: r -> if attr then None else cons_ 34 (parse attr r)
  | 93 :: r ->
    (match r with
     | 93 :: 62 :: _ -> if attr then cons_ 93 (parse attr r) else None
     | _ -> cons_ 93 (parse attr r))
  | 38 :: 97 :: 109 :: 112 :: 59 :: r -> cons_ 38 (parse attr r)
  | 38 :: 108 :: 116 :: 59 :: r -> cons_ 60 (parse attr r)
  | 38 :: 103 :: 116 :: 59 :: r -> cons_ 62 (parse attr r)
  | 38 :: 113 :: 117 :: 111 :: 116 :: 59 :: r -> cons_ 34 (parse attr r)
  | 38 :: 97 :: 112 :: 111 :: 115 :: 59 :: r -> cons_ 39 (parse attr r)
  | 38 :: 35 :: d :: r ->
    if is_digit d then
      (match dec_ref (d - 48) r with
       | Some (v, r') -> if cp_ok v then append_ (cp_units v) (parse attr r') else None
       | None -> None)
    else None
  | 38 :: _ -> None
  | 13 :: 10 :: r -> cons_ (if attr then 32 else 10) (parse attr r)
  | 13 :: r -> cons_ (if attr then 32 else 10) (parse attr r)
  | 10 :: r -> cons_ (if attr then 32 else 10) (parse attr r)
  | 9 :: r -> cons_ (if attr then 32 else 9) (parse attr r)
  | h :: r ->
    if is_hi h then
      (match r with
       | l :: r' -> if is_lo l then cons_ h (cons_ l (parse attr r')) else None
       | [] -> None)
    else if is_lo h then None
    else if bmp_ok h then cons_ h (parse attr r)
    else None

(* ---- the writers ------------------------------------------------------------------------- *)

let amp: str = [38; 97; 109; 112; 59]
let lt: str = [38; 108; 116; 59]
let gt: str = [38; 103; 116; 59]
let quot: str = [38; 113; 117; 111; 116; 59]
let cr_ref: str = [38; 35; 49; 51; 59]
let lf_ref: str = [38; 35; 49; 48; 59]
let tab_ref: str = [38; 35; 57; 59]

(* xml.ts:108, per unit: /[&<>]/g *)
let esc_unit (c: unit16) : str =
  if c = 38 then amp else if c = 60 then lt else if c = 62 then gt else [c]

let rec esc_text (s: str) : Tot str (decreases s) =
  match s with
  | [] -> []
  | h :: t -> esc_unit h @ esc_text t

(* String.prototype.replaceAll of one unit by a string *)
let rec replace_all (c: unit16) (r: str) (s: str) : Tot str (decreases s) =
  match s with
  | [] -> []
  | h :: t -> (if h = c then r else [h]) @ replace_all c r t

(* xml.ts:111: escapeText, then " \r \n \t in turn *)
let esc_attr (s: str) : str =
  replace_all 9 tab_ref
    (replace_all 10 lf_ref (replace_all 13 cr_ref (replace_all 34 quot (esc_text s))))

(* ---- the writer's result is the same as a per-unit map ----------------------------------- *)

let rec replace_append (c: unit16) (r: str) (a b: str)
    : Lemma (ensures replace_all c r (a @ b) == replace_all c r a @ replace_all c r b)
            (decreases a) =
  match a with
  | [] -> ()
  | _ :: t -> replace_append c r t b; append_assoc (if hd a = c then r else [hd a]) (replace_all c r t) (replace_all c r b)

let rec replace_absent (c: unit16) (r: str) (s: str)
    : Lemma (requires not (mem c s)) (ensures replace_all c r s == s) (decreases s) =
  match s with
  | [] -> ()
  | _ :: t -> replace_absent c r t

(* the entities hold none of " CR LF TAB, so the later replacements leave them alone *)
let esc_unit_clean (c: unit16)
    : Lemma (ensures (c = 38 || c = 60 || c = 62) ==>
                     (not (mem 34 (esc_unit c)) /\ not (mem 13 (esc_unit c)) /\
                      not (mem 10 (esc_unit c)) /\ not (mem 9 (esc_unit c)))) =
  ()

let esc_attr_unit (c: unit16) : str =
  if c = 34 then quot
  else if c = 13 then cr_ref
  else if c = 10 then lf_ref
  else if c = 9 then tab_ref
  else esc_unit c

let rec esc_attr_map (s: str) : Tot str (decreases s) =
  match s with
  | [] -> []
  | h :: t -> esc_attr_unit h @ esc_attr_map t

let all_replace_unit (c: unit16)
    : Lemma (ensures
        replace_all 9 tab_ref (replace_all 10 lf_ref (replace_all 13 cr_ref (replace_all 34 quot (esc_unit c))))
        == esc_attr_unit c) =
  ()

let attr_pass (x: str) : str =
  replace_all 9 tab_ref (replace_all 10 lf_ref (replace_all 13 cr_ref (replace_all 34 quot x)))

let attr_pass_append (a b: str) : Lemma (ensures attr_pass (a @ b) == attr_pass a @ attr_pass b) =
  replace_append 34 quot a b;
  replace_append 13 cr_ref (replace_all 34 quot a) (replace_all 34 quot b);
  replace_append 10 lf_ref (replace_all 13 cr_ref (replace_all 34 quot a))
    (replace_all 13 cr_ref (replace_all 34 quot b));
  replace_append 9 tab_ref
    (replace_all 10 lf_ref (replace_all 13 cr_ref (replace_all 34 quot a)))
    (replace_all 10 lf_ref (replace_all 13 cr_ref (replace_all 34 quot b)))

let rec esc_attr_is_map (s: str)
    : Lemma (ensures esc_attr s == esc_attr_map s) (decreases s) =
  match s with
  | [] -> ()
  | h :: t ->
    esc_attr_is_map t;
    attr_pass_append (esc_unit h) (esc_text t);
    all_replace_unit h

(* ---- the writers' output holds no markup that the reader refuses ------------------------- *)

let rec esc_text_no_markup (s: str)
    : Lemma (ensures not (mem 60 (esc_text s)) /\ not (mem 62 (esc_text s))) (decreases s) =
  match s with
  | [] -> ()
  | _ :: t -> esc_text_no_markup t

let esc_attr_unit_clean (c: unit16)
    : Lemma (ensures not (mem 60 (esc_attr_unit c)) /\ not (mem 34 (esc_attr_unit c)) /\
                     not (mem 13 (esc_attr_unit c)) /\ not (mem 10 (esc_attr_unit c)) /\
                     not (mem 9 (esc_attr_unit c))) =
  if c = 34 || c = 13 || c = 10 || c = 9 || c = 38 || c = 60 || c = 62 then
    (assert_norm (not (mem 60 quot) /\ not (mem 34 quot) /\ not (mem 13 quot) /\ not (mem 10 quot) /\ not (mem 9 quot));
     assert_norm (not (mem 60 cr_ref) /\ not (mem 34 cr_ref) /\ not (mem 13 cr_ref) /\ not (mem 10 cr_ref) /\ not (mem 9 cr_ref));
     assert_norm (not (mem 60 lf_ref) /\ not (mem 34 lf_ref) /\ not (mem 13 lf_ref) /\ not (mem 10 lf_ref) /\ not (mem 9 lf_ref));
     assert_norm (not (mem 60 tab_ref) /\ not (mem 34 tab_ref) /\ not (mem 13 tab_ref) /\ not (mem 10 tab_ref) /\ not (mem 9 tab_ref));
     assert_norm (not (mem 60 amp) /\ not (mem 34 amp) /\ not (mem 13 amp) /\ not (mem 10 amp) /\ not (mem 9 amp));
     assert_norm (not (mem 60 lt) /\ not (mem 34 lt) /\ not (mem 13 lt) /\ not (mem 10 lt) /\ not (mem 9 lt));
     assert_norm (not (mem 60 gt) /\ not (mem 34 gt) /\ not (mem 13 gt) /\ not (mem 10 gt) /\ not (mem 9 gt)))
  else ()

let rec esc_attr_no_markup (s: str)
    : Lemma (ensures (let e = esc_attr_map s in
                      not (mem 60 e) /\ not (mem 34 e) /\ not (mem 13 e) /\ not (mem 10 e) /\
                      not (mem 9 e)))
            (decreases s) =
  match s with
  | [] -> ()
  | h :: t ->
    esc_attr_no_markup t;
    esc_attr_unit_clean h;
    append_mem (esc_attr_unit h) (esc_attr_map t) 60;
    append_mem (esc_attr_unit h) (esc_attr_map t) 34;
    append_mem (esc_attr_unit h) (esc_attr_map t) 13;
    append_mem (esc_attr_unit h) (esc_attr_map t) 10;
    append_mem (esc_attr_unit h) (esc_attr_map t) 9;
    assert (not (mem 60 (esc_attr_unit h)) /\ not (mem 34 (esc_attr_unit h)) /\
            not (mem 13 (esc_attr_unit h)) /\ not (mem 10 (esc_attr_unit h)) /\
            not (mem 9 (esc_attr_unit h)))

let parse_entities (attr: bool) (rest: str)
    : Lemma (ensures
        parse attr (amp @ rest) == cons_ 38 (parse attr rest) /\
        parse attr (lt @ rest) == cons_ 60 (parse attr rest) /\
        parse attr (gt @ rest) == cons_ 62 (parse attr rest) /\
        parse attr (quot @ rest) == cons_ 34 (parse attr rest) /\
        parse attr (cr_ref @ rest) == append_ [13] (parse attr rest) /\
        parse attr (lf_ref @ rest) == append_ [10] (parse attr rest) /\
        parse attr (tab_ref @ rest) == append_ [9] (parse attr rest)) =
  ()

(* ---- escapeText as shipped ---------------------------------------------------------------- *)

(* one plain unit in content: no `&`, `<`, `>`, CR; a BMP XML character *)
let plain_text (h: unit16) =
  not (is_hi h) && not (is_lo h) && bmp_ok h && h <> 13 && h <> 60 && h <> 38 && h <> 62

let rec esc_text_ok (s: str)
    : Lemma (requires chars_ok s /\ not (mem 13 s))
            (ensures parse false (esc_text s) == Some s)
            (decreases s) =
  match s with
  | [] -> ()
  | h :: t ->
    esc_text_no_markup t;
    parse_entities false (esc_text t);
    if is_hi h then
      (match t with
       | l :: t' -> esc_text_ok t'; esc_text_no_markup t'
       | [] -> ())
    else esc_text_ok t

(*
  FINDING 1: CR in a name, a dead property value or a lock owner comes back as LF, because
  escapeText leaves it raw and the reader normalizes line ends. CR LF and a lone CR both.
*)
let esc_text_cr ()
    : Lemma (ensures parse false (esc_text [13]) == Some [10] /\
                     parse false (esc_text [97; 13; 10; 98]) == Some [97; 10; 98] /\
                     parse false (esc_text [97; 13; 98]) == Some [97; 10; 98]) =
  assert_norm (parse false (esc_text [13]) == Some [10]);
  assert_norm (parse false (esc_text [97; 13; 10; 98]) == Some [97; 10; 98]);
  assert_norm (parse false (esc_text [97; 13; 98]) == Some [97; 10; 98])

(*
  The multistatus holds a name only through esc_text (displayname) or through the percent-encoded
  href. So the document is well-formed exactly when the name is a string of XML characters:
  FINDING 2: a name with a control character such as U+0001, with U+FFFE or U+FFFF, makes the
  whole multistatus unparseable, for every entry in it. The same for a lone surrogate.
*)
let rec esc_text_iff (s: str)
    : Lemma (ensures Some? (parse false (esc_text s)) <==> chars_ok s) (decreases s) =
  match s with
  | [] -> ()
  | h :: t ->
    esc_text_no_markup t;
    parse_entities false (esc_text t);
    if is_hi h then
      (match t with
       | l :: t' -> esc_text_iff t'; esc_text_no_markup t'
       | [] -> ())
    else esc_text_iff t

let esc_text_illegal ()
    : Lemma (ensures
        parse false (esc_text [97; 1; 98]) == None /\
        parse false (esc_text [97; 0xFFFE; 98]) == None /\
        parse false (esc_text [97; 0xFFFF; 98]) == None /\
        parse false (esc_text [97; 0xD800; 98]) == None /\
        parse false (esc_text [0xDC00]) == None) =
  assert_norm (parse false (esc_text [97; 1; 98]) == None);
  assert_norm (parse false (esc_text [97; 0xFFFE; 98]) == None);
  assert_norm (parse false (esc_text [97; 0xFFFF; 98]) == None);
  assert_norm (parse false (esc_text [97; 0xD800; 98]) == None);
  assert_norm (parse false (esc_text [0xDC00]) == None)

(* ---- escapeAttribute as shipped: round-trips every string of XML characters ---------------- *)

let rec esc_attr_ok (s: str)
    : Lemma (requires chars_ok s)
            (ensures parse true (esc_attr_map s) == Some s)
            (decreases s) =
  match s with
  | [] -> ()
  | h :: t ->
    esc_attr_no_markup t;
    parse_entities true (esc_attr_map t);
    esc_attr_unit_clean h;
    if is_hi h then
      (match t with
       | l :: t' ->
         esc_attr_ok t';
         esc_attr_no_markup t';
         esc_attr_unit_clean l;
         parse_entities true (esc_attr_map t');
         assert (esc_attr_unit h == [h]);
         assert (esc_attr_unit l == [l]);
         assert (esc_attr_map s == h :: l :: esc_attr_map t');
         assert (parse true (esc_attr_map s) == cons_ h (cons_ l (parse true (esc_attr_map t'))))
       | [] -> ())
    else esc_attr_ok t

let esc_attr_shipped_ok (s: str)
    : Lemma (requires chars_ok s) (ensures parse true (esc_attr s) == Some s) =
  esc_attr_is_map s;
  esc_attr_ok s

(* ---- the fix: CR as a character reference, an illegal unit as U+FFFD ----------------------- *)

(* /[\0-\x08\x0B\x0C\x0E-\x1F￾￿\uD800-\uDFFF]/gu, replaced by "�". With the `u` flag a
   surrogate pair is one code point above U+FFFF, so only a lone surrogate matches. *)
let rec sanitize (s: str) : Tot str (decreases s) =
  match s with
  | [] -> []
  | h :: t ->
    if is_hi h then
      (match t with
       | l :: t' -> if is_lo l then h :: l :: sanitize t' else 0xFFFD :: sanitize t
       | [] -> [0xFFFD])
    else if is_lo h then 0xFFFD :: sanitize t
    else if bmp_ok h then h :: sanitize t
    else 0xFFFD :: sanitize t

let rec sanitize_ok (s: str) : Lemma (ensures chars_ok (sanitize s)) (decreases s) =
  match s with
  | [] -> ()
  | h :: t ->
    (match t with
     | l :: t' -> if is_hi h && is_lo l then sanitize_ok t' else sanitize_ok t
     | [] -> ())

let rec sanitize_id (s: str) : Lemma (requires chars_ok s) (ensures sanitize s == s) (decreases s) =
  match s with
  | [] -> ()
  | h :: t ->
    (match t with
     | l :: t' -> if is_hi h then sanitize_id t' else sanitize_id t
     | [] -> ())

(* escapeText with the fix: per unit, CR becomes `&#13;` *)
let esc_unit2 (c: unit16) : str = if c = 13 then cr_ref else esc_unit c

let rec esc_text2 (s: str) : Tot str (decreases s) =
  match s with
  | [] -> []
  | h :: t -> esc_unit2 h @ esc_text2 t

let rec esc_text2_no_markup (s: str)
    : Lemma (ensures not (mem 60 (esc_text2 s)) /\ not (mem 62 (esc_text2 s))) (decreases s) =
  match s with
  | [] -> ()
  | _ :: t -> esc_text2_no_markup t

(* every string of XML characters, CR and LF included, comes back as it was *)
let rec esc_text2_ok (s: str)
    : Lemma (requires chars_ok s) (ensures parse false (esc_text2 s) == Some s) (decreases s) =
  match s with
  | [] -> ()
  | h :: t ->
    esc_text2_no_markup t;
    parse_entities false (esc_text2 t);
    if is_hi h then
      (match t with
       | l :: t' -> esc_text2_ok t'; esc_text2_no_markup t'
       | [] -> ())
    else esc_text2_ok t

(* any string at all, a name with U+0001 or a lone surrogate included, gives a document that parses *)
let esc_text2_total (s: str)
    : Lemma (ensures parse false (esc_text2 (sanitize s)) == Some (sanitize s)) =
  sanitize_ok s;
  esc_text2_ok (sanitize s)

(* and a legal string is left as it is *)
let esc_text2_legal (s: str)
    : Lemma (requires chars_ok s) (ensures parse false (esc_text2 (sanitize s)) == Some s) =
  sanitize_id s;
  esc_text2_ok s
