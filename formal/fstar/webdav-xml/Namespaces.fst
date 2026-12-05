(*
  Models packages/webdav/src/xml.ts:

    clark / parseClark   (xml.ts:108, :110)   the stored name of a dead property, `{ns}local`
    serializeElement     (xml.ts:142)         the XML text stored for a dead property, a lock owner
                                              and the empty element of a propname answer

  Part A is the Clark name. A string is a list of characters; a local name is an XML name, so it
  never holds `}`, and a namespace name may.

  Part B is the namespace logic of serializeElement and of the reader that takes its output (a
  client, or saxes in `parseXml`). It leaves out the string layer, which XmlEscape.fst covers: an
  element is a namespace and a local name (numbers: 0 is no namespace, 1 is the XML namespace),
  attributes and children, and the text it writes is a syntax tree with its prefixes and
  declarations. The reader follows Namespaces in XML 1.0: a default namespace may not be the XML
  namespace, a prefix may not be bound to it or to no namespace, `xml` is bound by definition,
  an unprefixed attribute is in no namespace, and two attributes with one expanded name are an
  error.

  What is proved
    clark_last         parseClark with lastIndexOf round-trips every name
    clark_first        parseClark as shipped (indexOf) is wrong exactly when the namespace holds `}`
    ser_ok             the fixed serializeElement is read back as the element it was given, for
                       every element whose attributes have distinct expanded names
    ser_shipped_ok     the shipped one is, for every element that is not in the XML namespace
    ser_shipped_xml    ... and for an element in the XML namespace it is not: the reader refuses it
*)
module Namespaces

open FStar.List.Tot

(* ---- Part A: Clark names ----------------------------------------------------------------- *)

type chars = list nat

(* the text before and after the first `}` *)
let rec split_first (s: chars) : Tot (option (chars & chars)) (decreases s) =
  match s with
  | [] -> None
  | c :: t ->
    if c = 125 then Some ([], t)
    else
      (match split_first t with
       | Some (a, b) -> Some (c :: a, b)
       | None -> None)

(* the text before and after the last `}` *)
let rec split_last (s: chars) : Tot (option (chars & chars)) (decreases s) =
  match s with
  | [] -> None
  | c :: t ->
    (match split_last t with
     | Some (a, b) -> Some (c :: a, b)
     | None -> if c = 125 then Some ([], t) else None)

let clark (ns local: chars) : chars = 123 :: (ns @ (125 :: local))

(* name.indexOf("}") : the shipped parseClark; name.lastIndexOf("}") : the fix *)
let parse_clark_first (name: chars) : option (chars & chars) =
  match name with
  | _ :: rest -> split_first rest
  | [] -> None

let parse_clark_last (name: chars) : option (chars & chars) =
  match name with
  | _ :: rest -> split_last rest
  | [] -> None

let rec split_last_none (b: chars)
    : Lemma (requires not (mem 125 b)) (ensures split_last b == None) (decreases b) =
  match b with
  | [] -> ()
  | _ :: t -> split_last_none t

let rec split_last_join (a b: chars)
    : Lemma (requires not (mem 125 b)) (ensures split_last (a @ (125 :: b)) == Some (a, b))
            (decreases a) =
  match a with
  | [] -> split_last_none b
  | _ :: t -> split_last_join t b

let rec split_first_join (a b: chars)
    : Lemma (requires not (mem 125 a)) (ensures split_first (a @ (125 :: b)) == Some (a, b))
            (decreases a) =
  match a with
  | [] -> ()
  | _ :: t -> split_first_join t b

(* the fix is right for every namespace, a local name having no `}` *)
let clark_last (ns local: chars)
    : Lemma (requires not (mem 125 local)) (ensures parse_clark_last (clark ns local) == Some (ns, local)) =
  split_last_join ns local

(* the shipped code is right when the namespace has no `}` ... *)
let clark_first (ns local: chars)
    : Lemma (requires not (mem 125 ns)) (ensures parse_clark_first (clark ns local) == Some (ns, local)) =
  split_first_join ns local

(* ... and wrong when it has: namespace `a}b`, local `n` reads as namespace `a`, local `b}n` *)
let clark_first_wrong ()
    : Lemma (ensures
        parse_clark_first (clark [97; 125; 98] [110]) == Some ([97], [98; 125; 110]) /\
        parse_clark_first (clark [97; 125; 98] [110]) =!= Some ([97; 125; 98], [110])) =
  assert_norm (parse_clark_first (clark [97; 125; 98] [110]) == Some ([97], [98; 125; 110]))

(* ---- Part B: the namespace logic of serializeElement ------------------------------------- *)

noeq type attr = | A: ans: nat -> alocal: nat -> avalue: nat -> attr

noeq type node =
  | Txt: nat -> node
  | El: ens: nat -> elocal: nat -> attrs: list attr -> kids: list node -> node

type pfx = | NoP | XmlP | Idx: nat -> pfx

noeq type sattr = | SA: p: pfx -> sl: nat -> sv: nat -> sattr

(* an element as written: `xml:` prefix or not, `xmlns="..."` or not, `xmlns:a<i>="..."`, attributes *)
noeq type syn =
  | STxt: nat -> syn
  | SEl: xmlp: bool -> sl: nat -> dflt: option nat -> decls: list (nat & nat) ->
         sattrs: list sattr -> skids: list syn -> syn

(* attributes.forEach((attribute, index) => ...) *)
let rec ser_attrs (i: nat) (l: list attr)
    : Tot (list (nat & nat) & list sattr) (decreases l) =
  match l with
  | [] -> ([], [])
  | A ns lo v :: t ->
    let (d, a) = ser_attrs (i + 1) t in
    if ns = 0 then (d, SA NoP lo v :: a)
    else if ns = 1 then (d, SA XmlP lo v :: a)
    else ((i, ns) :: d, SA (Idx i) lo v :: a)

(* fix = false is the shipped writer; fix = true writes an element in the XML namespace as `xml:` *)
let rec ser (fix: bool) (n: node) (inh: nat) : Tot syn (decreases %[n; 1]) =
  match n with
  | Txt v -> STxt v
  | El ens lo attrs kids ->
    let inxml = fix && ens = 1 in
    let dflt = if inxml || ens = inh then None else Some ens in
    let (decls, sa) = ser_attrs 0 attrs in
    SEl inxml lo dflt decls sa (ser_list fix kids (if inxml then inh else ens))

and ser_list (fix: bool) (l: list node) (inh: nat) : Tot (list syn) (decreases %[l; 0]) =
  match l with
  | [] -> []
  | h :: t -> ser fix h inh :: ser_list fix t inh

(* ---- the reader ---------------------------------------------------------------------------- *)

noeq type scope = | Sc: dflt: nat -> binds: list (nat & nat) -> scope

let decls_ok (decls: list (nat & nat)) =
  for_all (fun (d: nat & nat) -> snd d <> 0 && snd d <> 1) decls

let dflt_ok (d: option nat) = match d with | Some 1 -> false | _ -> true

let rec res_attrs (binds: list (nat & nat)) (l: list sattr)
    : Tot (option (list attr)) (decreases l) =
  match l with
  | [] -> Some []
  | SA p lo v :: t ->
    (match res_attrs binds t with
     | None -> None
     | Some rest ->
       (match p with
        | NoP -> Some (A 0 lo v :: rest)
        | XmlP -> Some (A 1 lo v :: rest)
        | Idx i ->
          (match assoc i binds with
           | Some ns -> Some (A ns lo v :: rest)
           | None -> None)))

let rec has_name (l: list attr) (ns lo: nat) : Tot bool (decreases l) =
  match l with
  | [] -> false
  | A n l' _ :: t -> (n = ns && l' = lo) || has_name t ns lo

let rec uniq (l: list attr) : Tot bool (decreases l) =
  match l with
  | [] -> true
  | A n lo _ :: t -> not (has_name t n lo) && uniq t

let rec res (sc: scope) (s: syn) : Tot (option node) (decreases %[s; 1]) =
  match s with
  | STxt v -> Some (Txt v)
  | SEl xmlp lo dflt decls sa kids ->
    if not (decls_ok decls) || not (dflt_ok dflt) then None
    else
      let nd = (match dflt with | Some n -> n | None -> sc.dflt) in
      let binds = decls @ sc.binds in
      (match res_attrs binds sa with
       | None -> None
       | Some attrs ->
         if not (uniq attrs) then None
         else
           (match res_list (Sc nd binds) kids with
            | None -> None
            | Some ks -> Some (El (if xmlp then 1 else nd) lo attrs ks)))

and res_list (sc: scope) (l: list syn) : Tot (option (list node)) (decreases %[l; 0]) =
  match l with
  | [] -> Some []
  | h :: t ->
    (match res sc h, res_list sc t with
     | Some n, Some r -> Some (n :: r)
     | _ -> None)

(* ---- attributes: each prefixed attribute finds the declaration written on its own element --- *)

let rec pre_lt (pre: list (nat & nat)) (n: nat) : Tot bool (decreases pre) =
  match pre with
  | [] -> true
  | (k, _) :: t -> k < n && pre_lt t n

let rec assoc_skip (j: nat) (pre x: list (nat & nat))
    : Lemma (requires pre_lt pre j) (ensures assoc j (pre @ x) == assoc j x) (decreases pre) =
  match pre with
  | [] -> ()
  | _ :: t -> assoc_skip j t x

let rec pre_lt_snoc (pre: list (nat & nat)) (n: nat) (e: nat & nat)
    : Lemma (requires pre_lt pre n /\ fst e < n + 1)
            (ensures pre_lt (pre @ [e]) (n + 1)) (decreases pre) =
  match pre with
  | [] -> ()
  | _ :: t -> pre_lt_snoc t n e

let rec pre_lt_weaken (pre: list (nat & nat)) (n: nat)
    : Lemma (requires pre_lt pre n) (ensures pre_lt pre (n + 1)) (decreases pre) =
  match pre with
  | [] -> ()
  | _ :: t -> pre_lt_weaken t n

let rec attrs_ok (i0: nat) (l: list attr) (pre post: list (nat & nat))
    : Lemma (requires pre_lt pre i0)
            (ensures res_attrs (pre @ (fst (ser_attrs i0 l) @ post)) (snd (ser_attrs i0 l)) == Some l)
            (decreases l) =
  match l with
  | [] -> ()
  | A ns lo v :: t ->
    if ns = 0 || ns = 1 then
      (pre_lt_weaken pre i0; attrs_ok (i0 + 1) t pre post)
    else begin
      let d_t = fst (ser_attrs (i0 + 1) t) in
      pre_lt_snoc pre i0 (i0, ns);
      attrs_ok (i0 + 1) t (pre @ [(i0, ns)]) post;
      append_assoc pre [(i0, ns)] (d_t @ post);
      assoc_skip i0 pre ((i0, ns) :: (d_t @ post))
    end

(* ---- the whole element --------------------------------------------------------------------- *)

let rec valid (n: node) : Tot bool (decreases %[n; 1]) =
  match n with
  | Txt _ -> true
  | El _ _ a k -> uniq a && valid_list k

and valid_list (l: list node) : Tot bool (decreases %[l; 0]) =
  match l with
  | [] -> true
  | h :: t -> valid h && valid_list t

(* no element in the XML namespace *)
let rec no_xml (n: node) : Tot bool (decreases %[n; 1]) =
  match n with
  | Txt _ -> true
  | El ens _ _ k -> ens <> 1 && no_xml_list k

and no_xml_list (l: list node) : Tot bool (decreases %[l; 0]) =
  match l with
  | [] -> true
  | h :: t -> no_xml h && no_xml_list t

let rec ser_decls_ok (l: list attr) (i0: nat)
    : Lemma (ensures decls_ok (fst (ser_attrs i0 l))) (decreases l) =
  match l with
  | [] -> ()
  | _ :: t -> ser_decls_ok t (i0 + 1)

(*
  The writer's output is read back as the element: fix = true for every element with distinct
  attribute names; fix = false, the shipped writer, for every element that is not in the XML
  namespace. `inh` is the default namespace in scope where the element is written, which the
  reader has as `Sc inh`.
*)
let rec ser_ok (fix: bool) (n: node) (inh: nat) (binds: list (nat & nat))
    : Lemma (requires valid n /\ (fix \/ no_xml n))
            (ensures res (Sc inh binds) (ser fix n inh) == Some n)
            (decreases %[n; 1]) =
  match n with
  | Txt _ -> ()
  | El ens lo attrs kids ->
    let inxml = fix && ens = 1 in
    let (decls, sa) = ser_attrs 0 attrs in
    ser_decls_ok attrs 0;
    attrs_ok 0 attrs [] binds;
    ser_list_ok fix kids (if inxml then inh else ens) (decls @ binds)

and ser_list_ok (fix: bool) (l: list node) (inh: nat) (binds: list (nat & nat))
    : Lemma (requires valid_list l /\ (fix \/ no_xml_list l))
            (ensures res_list (Sc inh binds) (ser_list fix l inh) == Some l)
            (decreases %[l; 0]) =
  match l with
  | [] -> ()
  | h :: t -> ser_ok fix h inh binds; ser_list_ok fix t inh binds

(* the fix: every element with distinct attribute names, the XML namespace included *)
let ser_fixed_ok (n: node) : Lemma (requires valid n) (ensures res (Sc 0 []) (ser true n 0) == Some n) =
  ser_ok true n 0 []

(* the shipped writer: every element outside the XML namespace *)
let ser_shipped_ok (n: node)
    : Lemma (requires valid n /\ no_xml n) (ensures res (Sc 0 []) (ser false n 0) == Some n) =
  ser_ok false n 0 []

(*
  FINDING: the shipped writer, for a property `<xml:y>` (or any element in the XML namespace), writes
  `<y xmlns="http://www.w3.org/XML/1998/namespace"/>`, a default namespace that the reader refuses,
  so the next PROPFIND of the file that holds it is not well-formed.
*)
let ser_shipped_xml ()
    : Lemma (ensures res (Sc 0 []) (ser false (El 1 5 [] []) 0) == None /\
                     res (Sc 0 []) (ser true (El 1 5 [] []) 0) == Some (El 1 5 [] []) /\
                     (* below a property in another namespace as well *)
                     res (Sc 0 []) (ser false (El 7 5 [] [El 1 6 [] []]) 0) == None /\
                     res (Sc 0 []) (ser true (El 7 5 [] [El 1 6 [] []]) 0) == Some (El 7 5 [] [El 1 6 [] []])) =
  assert_norm (res (Sc 0 []) (ser false (El 1 5 [] []) 0) == None);
  assert_norm (res (Sc 0 []) (ser true (El 1 5 [] []) 0) == Some (El 1 5 [] []));
  assert_norm (res (Sc 0 []) (ser false (El 7 5 [] [El 1 6 [] []]) 0) == None);
  assert_norm (res (Sc 0 []) (ser true (El 7 5 [] [El 1 6 [] []]) 0) == Some (El 7 5 [] [El 1 6 [] []]))
