import { requestOf } from "./requests";
import type { Operation } from "./spec";

// For the tests: the call an operation's examples make, as a server would see it asked for.

export interface Call {
  readonly method: string;
  /** The path with its parameters as `<name>`, and the query the example sends. */
  readonly path: string;
  /** True when the request carries the session cookie. */
  readonly session: boolean;
  /** True for a request that sends the `origin` header. */
  readonly write: boolean;
  readonly body: unknown;
}

export const callOf = (operation: Operation): Call => {
  const { method, path, auth, headers, body } = requestOf(operation);
  return {
    method,
    path: path.map(String).join(""),
    session: auth.length > 0,
    write: headers.some(([name]) => name === "origin"),
    body,
  };
};
