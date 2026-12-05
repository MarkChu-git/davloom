import bend, { type BendFailure } from "./compiled/statuses.mjs";

/** The storage contract's failures, as `@davloom/core` names them. */
export type FailureName =
  | "not-found"
  | "no-parent"
  | "exists"
  | "is-collection"
  | "not-collection"
  | "into-itself"
  | "root"
  | "insufficient-storage"
  | "too-large"
  | "size-mismatch"
  | "unavailable"
  | "name-refused"
  | "name-refused-replaced"
  | "hidden-objects"
  | "cross-backend"
  | "too-many"
  | "precondition-failed";

const FAILURES: Record<FailureName, BendFailure> = {
  "not-found": { $: "FNotFound" },
  "no-parent": { $: "FNoParent" },
  exists: { $: "FExists" },
  "is-collection": { $: "FIsCollection" },
  "not-collection": { $: "FNotCollection" },
  "into-itself": { $: "FIntoItself" },
  root: { $: "FRoot" },
  "insufficient-storage": { $: "FInsufficientStorage" },
  "too-large": { $: "FTooLarge" },
  "size-mismatch": { $: "FSizeMismatch" },
  unavailable: { $: "FUnavailable" },
  "name-refused": { $: "FNameRefused" },
  "name-refused-replaced": { $: "FNameRefusedReplaced" },
  "hidden-objects": { $: "FHiddenObjects" },
  "cross-backend": { $: "FCrossBackend" },
  "too-many": { $: "FTooMany" },
  "precondition-failed": { $: "FPreconditionFailed" },
};

export const FAILURE_NAMES: readonly FailureName[] = [
  "not-found",
  "no-parent",
  "exists",
  "is-collection",
  "not-collection",
  "into-itself",
  "root",
  "insufficient-storage",
  "too-large",
  "size-mismatch",
  "unavailable",
  "name-refused",
  "name-refused-replaced",
  "hidden-objects",
  "cross-backend",
  "too-many",
  "precondition-failed",
];

/** The HTTP status that answers a failure (laws failure_status_exact and failure_class_exact). */
export const failureStatus = (failure: FailureName): number => bend.status(FAILURES[failure]);

/**
 * The HTTP status that answers a failure of COPY or MOVE (law transfer_status_exact): 412 for an
 * existing destination, 403 for the root and a copy into itself, otherwise `failureStatus`.
 */
export const transferFailureStatus = (failure: FailureName): number =>
  bend.transfer_status(FAILURES[failure]);
