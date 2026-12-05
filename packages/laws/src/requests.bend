import Base

# Decisions about request headers that need no IO: the Depth and Overwrite of COPY and MOVE
# (RFC 4918 §9.8, §9.9, §10.2, §10.6), the validator of If-Range (RFC 9110 §13.1.5) and the
# timeout of a lock (RFC 4918 §10.7). The wrapper reads the header text and passes what it found.

# What a Depth header came to.
type Depth is Data:
  DAbsent{}
  DZero{}
  DOne{}
  DInfinity{}
  # The header is present and says none of 0, 1 or infinity.
  DMalformed{}

type Gate is Data:
  # 400 Bad Request
  GRefused{}
  # Copy the whole tree; a missing Depth means this too.
  GDeep{}
  # Copy the resource and none of its members.
  GShallow{}

def depth_gate(depth: Depth, move: Bool) -> Gate:
  match depth:
    case DAbsent{}:
      GDeep{}
    case DZero{}:
      Bool.pick(Gate, move, GRefused{}, GShallow{})
    case DOne{}:
      GRefused{}
    case DInfinity{}:
      GDeep{}
    case DMalformed{}:
      GRefused{}

# `overwrite_ok` holds when the Overwrite header is absent, T or F; `move` holds for MOVE.
def transfer_gate(overwrite_ok: Bool, depth: Depth, move: Bool) -> Gate:
  match overwrite_ok:
    case False{}:
      GRefused{}
    case True{}:
      depth_gate(depth, move)

# Whether an If-Range header lets a Range request go ahead. `tagged` holds when the header parses
# as entity tags (it starts with a quote or W/ and is well formed), `wildcard` when that list is
# `*`, `single` when it lists exactly one tag, `weak` when that tag is weak, `tag_equal` when its
# opaque tag is the representation's, and `date_equal` when the header is an HTTP date equal to
# the representation's Last-Modified. When it does not, the whole representation is sent.
def range_valid(
  tagged: Bool, wildcard: Bool, single: Bool, weak: Bool, tag_equal: Bool, date_equal: Bool
) -> Bool:
  match tagged:
    case True{}:
      Bool.and(Bool.and(Bool.not(wildcard), single), Bool.and(Bool.not(weak), tag_equal))
    case False{}:
      date_equal

# What a Timeout header asked for: nothing usable, `Infinite`, or `Second-n`.
type Requested is Data:
  RAbsent{}
  RInfinite{}
  RSeconds{n: Nat}

# At least one second, and at most `max` seconds; a request for no limit gets `max`. A `max` of
# zero is not a configuration the server accepts, and a request for seconds then still gets one.
def clamp_seconds(+n: Nat, +max: Nat) -> Nat:
  match n max:
    case 0n _:
      1n
    case 1n+np 0n:
      1n
    case 1n+np 1n+mp:
      1n+Nat.min(np, mp)

def timeout(r: Requested, +max: Nat) -> Nat:
  match r:
    case RAbsent{}:
      max
    case RInfinite{}:
      max
    case RSeconds{+n}:
      clamp_seconds(n, max)
