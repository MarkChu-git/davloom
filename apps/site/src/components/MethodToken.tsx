import { Token } from "@astryxdesign/core/Token";
import type { Method } from "../api/spec";

const COLORS = {
  GET: "green",
  POST: "blue",
  PUT: "orange",
  PATCH: "orange",
  DELETE: "red",
} as const satisfies Record<Method, "green" | "blue" | "orange" | "red">;

/** The HTTP method of an operation, in the color the reference gives it everywhere. */
export const MethodToken = ({ method }: { method: Method }) => (
  <Token label={method} size="sm" color={COLORS[method]} />
);
