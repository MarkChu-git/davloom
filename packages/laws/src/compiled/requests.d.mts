import type { Ctor } from "../bend";

export type BendDepth =
  | Ctor<"DAbsent">
  | Ctor<"DZero">
  | Ctor<"DOne">
  | Ctor<"DInfinity">
  | Ctor<"DMalformed">;
export type BendGate = Ctor<"GRefused"> | Ctor<"GDeep"> | Ctor<"GShallow">;
export type BendRequested = Ctor<"RAbsent"> | Ctor<"RInfinite"> | Ctor<"RSeconds", { n: number }>;

declare const module: {
  transfer_gate(overwriteOk: boolean, depth: BendDepth, move: boolean): BendGate;
  range_valid(
    tagged: boolean,
    wildcard: boolean,
    single: boolean,
    weak: boolean,
    tagEqual: boolean,
    dateEqual: boolean,
  ): boolean;
  timeout(requested: BendRequested, max: number): number;
};
export default module;
