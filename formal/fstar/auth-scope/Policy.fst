(*
  Models packages/laws/src/policy.bend:129 `authorize` and :182 `authorize_scoped` (called from
  apps/api/src/app.ts:484 with relationOf(target) and relationOf(destination), destination "outside"
  when the request has none).

  Proved:
    ro_allows_only_reads   a Read Only key is allowed OPTIONS, GET, HEAD and PROPFIND, nothing else
    rw_covers_ro           permission lattice: whatever Read Only may do, Read / Write may
    transfer_needs_both    COPY and MOVE are allowed only when the key may write and both source
                           and Destination are Inside its roots
    outside_denied         an Outside target is never allowed; unknown methods never are
    above_browses_only     Above its roots a key may only OPTIONS and PROPFIND
    relation_monotone      a wider relation of target or destination never turns an allow into a
                           deny
  The proofs in PROOF.bend cover the same laws inside Bend; this model exists to state them next to
  Scope.fst and to check the properties as the PRD words them.
*)
module Policy

type access =
  | ReadOnly
  | ReadWrite

type meth =
  | MOptions
  | MGet
  | MHead
  | MPropfind
  | MPut
  | MMkcol
  | MDelete
  | MProppatch
  | MCopy
  | MMove
  | MLock
  | MUnlock
  | MOther

type relation =
  | Inside
  | Above
  | Outside

let can_write (a: access) : bool = a = ReadWrite

let writes_target (m: meth) : bool =
  match m with
  | MOptions | MGet | MHead | MPropfind | MCopy -> false
  | _ -> true

let has_destination (m: meth) : bool = m = MCopy || m = MMove
let is_known (m: meth) : bool = m <> MOther

let browses (m: meth) : bool = m = MOptions || m = MPropfind

let authorize (a: access) (m: meth) (target_in dest_in: bool) : bool =
  is_known m && target_in
  && ((not (writes_target m)) || can_write a)
  && ((not (has_destination m)) || (dest_in && can_write a))

let is_inside (r: relation) : bool = r = Inside

let authorize_scoped (a: access) (m: meth) (target dest: relation) : bool =
  match target with
  | Inside -> authorize a m true (is_inside dest)
  | Above -> browses m
  | Outside -> false

let ro_allows_only_reads (m: meth) (t d: relation)
  : Lemma (requires authorize_scoped ReadOnly m t d)
          (ensures m = MOptions \/ m = MGet \/ m = MHead \/ m = MPropfind) = ()

let rw_covers_ro (m: meth) (t d: relation)
  : Lemma (requires authorize_scoped ReadOnly m t d) (ensures authorize_scoped ReadWrite m t d) = ()

let transfer_needs_both (a: access) (m: meth) (t d: relation)
  : Lemma (requires authorize_scoped a m t d /\ (m = MCopy \/ m = MMove))
          (ensures a = ReadWrite /\ t = Inside /\ d = Inside) = ()

let outside_denied (a: access) (m: meth) (d: relation)
  : Lemma (ensures not (authorize_scoped a m Outside d) /\ not (authorize_scoped a MOther Inside d)) = ()

let above_browses_only (a: access) (m: meth) (d: relation)
  : Lemma (requires authorize_scoped a m Above d) (ensures m = MOptions \/ m = MPropfind) = ()

(* Outside < Above < Inside, and a key's allow set only grows with it. *)
let rank (r: relation) : int =
  match r with
  | Outside -> 0
  | Above -> 1
  | Inside -> 2

let relation_monotone (a: access) (m: meth) (t t' d d': relation)
  : Lemma (requires authorize_scoped a m t d /\ rank t <= rank t' /\ rank d <= rank d')
          (ensures authorize_scoped a m t' d') = ()

(* A key without a scope sees every path as Inside, so it gets exactly `authorize` with both in. *)
let unscoped_is_authorize (a: access) (m: meth)
  : Lemma (authorize_scoped a m Inside Inside == authorize a m true true) = ()
