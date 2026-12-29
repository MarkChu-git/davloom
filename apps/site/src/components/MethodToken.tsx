import { Token } from "@astryxdesign/core/Token";
import type { Method } from "../api/spec";

const COLORS = {
  GET: "green",
  POST: "blue",
  PUT: "orange",
  PATCH: "orange",
  DELETE: "red",
  HEAD: "gray",
  OPTIONS: "gray",
  TRACE: "gray",
} as const satisfies Record<Method, "green" | "blue" | "orange" | "red" | "gray">;

/** The HTTP method of an operation, in the color the reference gives it everywhere. */
export const MethodToken = ({ method }: { method: Method }) => (
  <Token label={method} size="sm" color={COLORS[method]} />
);
