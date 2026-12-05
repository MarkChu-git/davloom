(**
  Models the base-path test and stripping of packages/webdav/src/paths.ts:

    parseDavPath lines 5-8:   `pathname !== basePath && !pathname.startsWith(basePath + "/")` -> null
                              `pathname.slice(basePath.length).split("/").filter(s => s !== "")`
    parseDestination lines 56-58: the same prefix test on the Destination's pathname
    handler.ts dispatch line 940: the 400/404 split uses the same test

  A URL pathname is `/` followed by its segments joined with `/`; a segment holds no `/` (the URL
  parser splits there, and `%2F` is three characters). Write `join [s1; s2] = "/s1/s2"`.

  Proved:
   1. `accepted`: `pathname === base || pathname.startsWith(base + "/")` holds exactly when the
      base's segments are a prefix of the pathname's segments (so `/davx/a` and `/dav%2Fx` are not
      under `/dav`, and `/dav/` is), for any base that is itself `join` of slash-free segments.
   2. What `slice(base.length)` leaves, split on `/` with the empty pieces dropped, is the pathname's
      segments after the base with the empty ones dropped: nothing before the base leaks in and no
      segment of the base is read as a name.
   3. Shape of a misconfiguration (asserted, not a theorem about the product): a base that ends in
      `/`, such as "/dav/", is the segments "dav" and "", so by 1 it accepts only pathnames that
      have an empty segment after "dav" ("/dav//x"). The only base in use is "/dav"
      (apps/api/src/app.ts), and `createWebDavHandler` does not reject the other shapes.
*)
module MountPrefix

open FStar.List.Tot

type str = list nat

let slash : nat = 47

let slash_free (s: str) : bool = not (mem slash s)

let rec all_slash_free (ss: list str) : bool =
  match ss with | [] -> true | s :: r -> slash_free s && all_slash_free r

(** "/s1/s2/..." *)
let rec join (ss: list str) : str =
  match ss with | [] -> [] | s :: r -> slash :: (s @ join r)

let starts_with_slash_or_empty (x: str) : bool =
  match x with | [] -> true | c :: _ -> c = slash

let join_head (ss: list str)
  : Lemma (ensures starts_with_slash_or_empty (join ss)) = ()

let rec join_append (a: list str) (b: list str)
  : Lemma (ensures join (a @ b) == join a @ join b) =
  match a with | [] -> () | s :: r -> join_append r b; append_assoc s (join r) (join b)

(** A slash-free `s` followed by `x` and a slash-free `b` followed by `y` are the same string only
    when `s = b` and `x = y`, when `x` and `y` each start with `/` or are empty. *)
let rec split_unique (s: str) (b: str) (x: str) (y: str)
  : Lemma (requires slash_free s /\ slash_free b
                  /\ starts_with_slash_or_empty x /\ starts_with_slash_or_empty y
                  /\ s @ x == b @ y)
          (ensures s == b /\ x == y) =
  match s, b with
  | [], [] -> ()
  | [], _ :: _ -> () // x would start with a character of b, which is not a slash
  | _ :: _, [] -> () // y would start with a character of s, which is not a slash
  | _ :: st, _ :: bt -> split_unique st bt x y

// ---- 1. The test is a segment prefix -------------------------------------------------------

(** `z` is what follows the base: nothing, or `/` and more. *)
let rec prefix_stripped (bs: list str) (ps: list str) (z: str)
  : Lemma (requires all_slash_free bs /\ all_slash_free ps
                  /\ starts_with_slash_or_empty z /\ join ps == join bs @ z)
          (ensures (exists (rest: list str). ps == bs @ rest /\ join rest == z))
          (decreases bs) =
  match bs with
  | [] -> ()
  | b :: bt ->
    (match ps with
     | [] -> ()
     | s :: pt ->
       join_head pt;
       join_head bt;
       append_assoc b (join bt) z;
       split_unique s b (join pt) (join bt @ z);
       prefix_stripped bt pt z)

(** The JavaScript test, `pathname === base || pathname.startsWith(base + "/")`. *)
let js_accepts (pathname: str) (base: str) : Type0 =
  pathname == base \/ (exists (t: str). pathname == base @ (slash :: t))

(** The test accepts only a pathname whose segments start with the base's segments... *)
let accepted_implies_prefix (bs: list str) (ps: list str)
  : Lemma (requires all_slash_free bs /\ all_slash_free ps /\ js_accepts (join ps) (join bs))
          (ensures (exists (rest: list str). ps == bs @ rest)) =
  if join ps = join bs then begin
    append_l_nil (join bs);
    prefix_stripped bs ps []
  end else
    eliminate exists (t: str). join ps == join bs @ (slash :: t)
    returns (exists (rest: list str). ps == bs @ rest)
    with _. prefix_stripped bs ps (slash :: t)

(** ... and every such pathname is accepted. *)
let prefix_implies_accepted (bs: list str) (rest: list str)
  : Lemma (requires all_slash_free bs /\ all_slash_free rest)
          (ensures js_accepts (join (bs @ rest)) (join bs)) =
  join_append bs rest;
  match rest with
  | [] -> append_l_nil (join bs)
  | r :: rt -> assert (join rest == slash :: (r @ join rt))

// ---- 2. What is stripped and read ----------------------------------------------------------

(** JavaScript's `split("/")`. *)
let rec split_slash (x: str) : list str =
  match x with
  | [] -> [[]]
  | c :: r ->
    if c = slash then [] :: split_slash r
    else (match split_slash r with | h :: t -> (c :: h) :: t | [] -> [[c]])

let rec split_slash_prefix (s: str) (w: str)
  : Lemma (requires slash_free s)
          (ensures (match split_slash w with
                    | h :: t -> split_slash (s @ w) == (s @ h) :: t
                    | [] -> True)) =
  match s with | [] -> () | _ :: r -> split_slash_prefix r w

(** `split("/")` of "/s1/s2" is "", s1, s2. *)
let rec split_join (rs: list str)
  : Lemma (requires all_slash_free rs) (ensures split_slash (join rs) == [] :: rs) =
  match rs with
  | [] -> ()
  | s :: r ->
    split_join r;
    split_slash_prefix s (join r)

let rec drop_empty (ss: list str) : list str =
  match ss with | [] -> [] | s :: r -> if Nil? s then drop_empty r else s :: drop_empty r

(** `.filter(s => s !== "")` of the split: the non-empty segments after the base. *)
let names_read (rest: list str)
  : Lemma (requires all_slash_free rest)
          (ensures drop_empty (split_slash (join rest)) == drop_empty rest) =
  split_join rest

// ---- 3. A base that ends in `/` -------------------------------------------------------------

(** For the base "/dav/" (segments "dav" and ""), "/dav/x" is not accepted: the test wants "/dav//". *)
let _ =
  assert_norm (join [[100; 97; 118]; []] == [47; 100; 97; 118; 47]);
  assert_norm (join [[100; 97; 118]; [120]] == [47; 100; 97; 118; 47; 120])
