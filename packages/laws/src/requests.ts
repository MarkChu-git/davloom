import { isNat } from "./bend";
import bend, { type BendDepth, type BendRequested } from "./compiled/requests.mjs";

/** What a Depth header came to: absent, one of its three values, or malformed. */
export type DepthHeader = "absent" | "0" | "1" | "infinity" | "malformed";

/** `refused` is a 400; `deep` copies or moves the whole tree; `shallow` copies only the resource. */
export type TransferGate = "refused" | "deep" | "shallow";

const DEPTHS: Record<DepthHeader, BendDepth> = {
  absent: { $: "DAbsent" },
  "0": { $: "DZero" },
  "1": { $: "DOne" },
  infinity: { $: "DInfinity" },
  malformed: { $: "DMalformed" },
};
const GATES = { GRefused: "refused", GDeep: "deep", GShallow: "shallow" } as const;

/**
 * Decides what the Depth and Overwrite headers of a COPY or MOVE allow (laws transfer_gate_exact,
 * move_never_shallow and bad_overwrite_refused). `overwriteValid` holds when Overwrite is absent,
 * T or F.
 */
export const transferGate = (
  overwriteValid: boolean,
  depth: DepthHeader,
  move: boolean,
): TransferGate => GATES[bend.transfer_gate(overwriteValid, DEPTHS[depth], move).$];

/** What an If-Range header found out about its validator, as `range_valid` takes it. */
export interface RangeValidator {
  /** The header starts with a quote or W/ and parses as entity tags. */
  readonly tagged: boolean;
  /** That list is `*`. */
  readonly wildcard: boolean;
  /** It lists exactly one tag. */
  readonly single: boolean;
  /** That tag is weak. */
  readonly weak: boolean;
  /** Its opaque tag is the representation's. */
  readonly tagEqual: boolean;
  /** The header is an HTTP date equal to the representation's Last-Modified. */
  readonly dateEqual: boolean;
}

/** Whether an If-Range header lets the Range go ahead (laws range_valid_exact and its corollaries). */
export const ifRangeValid = (v: RangeValidator): boolean =>
  bend.range_valid(v.tagged, v.wildcard, v.single, v.weak, v.tagEqual, v.dateEqual);

/** What a Timeout header asked for: nothing usable, an infinite timeout, or a number of seconds. */
export type TimeoutRequest = "absent" | "infinite" | number;

// Bend stops above 2^48 − 1, so larger client values are clamped first. A configured maximum is
// below that, so a clamped request still reaches the maximum and is cut to it.
const clamp = (value: number): number => Math.min(value, 2 ** 48 - 2);

/**
 * The seconds a lock lasts: the longest timeout `max` for no or an infinite request, and for
 * `Second-n` at least one second and at most `max` (laws timeout_absent_is_max,
 * timeout_infinite_is_max and timeout_seconds_exact).
 */
export const lockTimeout = (request: TimeoutRequest, max: number): number => {
  if (!isNat(max) || max >= 2 ** 48 - 1) throw new RangeError(`not a timeout: ${max}`);
  const requested: BendRequested =
    request === "absent"
      ? { $: "RAbsent" }
      : request === "infinite"
        ? { $: "RInfinite" }
        : { $: "RSeconds", n: clamp(request) };
  return bend.timeout(requested, max);
};
