import {
  BASE,
  createRequests,
  type Operation,
  type RequestSample,
} from "@davloom/docs-engine/openapi";
import openApi from "./openapi.json";
import { REFERENCE } from "./spec";

// The example requests of the API, which the documentation engine writes in curl, JavaScript,
// Python and Go. Each reads the instance's address from `DAVLOOM_URL`; curl sends the cookie jar
// that signing in wrote, the others the value of the session cookie from `DAVLOOM_SESSION`, under
// the name the address calls for (`SECURE_PREFIX`).

export type { RequestLanguage, RequestSample } from "@davloom/docs-engine/openapi";

/**
 * The name of the session cookie, as the OpenAPI document's security scheme `session` gives it.
 * The examples and the page say this name; the document is where it is decided.
 */
export const SESSION_COOKIE: string = openApi.components.securitySchemes.session.name;

/**
 * Better Auth names the session cookie with the `__Secure-` prefix when the instance's address is
 * `https://` (a secure cookie), and with the scheme's name alone on `http://`. Each example picks
 * the name from `DAVLOOM_URL` as the server does from its own address.
 */
export const SECURE_PREFIX = "__Secure-";

/** The example requests of every operation, as the engine's pages ask for them. */
export const requests = createRequests(REFERENCE, {
  base: { env: "DAVLOOM_URL" },
  auth: {
    session: {
      in: "cookie",
      name: SESSION_COOKIE,
      value: { env: "DAVLOOM_SESSION" },
      securePrefix: SECURE_PREFIX,
      jar: "jar.txt",
    },
  },
  // The server takes a request that changes something only with an `origin` header naming the
  // instance and a JSON content type, even when it has no body.
  headers: ({ method }) =>
    method === "GET"
      ? []
      : [
          ["origin", [BASE]],
          ["content-type", ["application/json"]],
        ],
});

export const { requestOf, samplesOf: requestSamples } = requests;

/** The example request in curl, the one a page shows first. */
export const curlOf = (operation: Operation): string => {
  const sample: RequestSample | undefined = requestSamples(operation).find(
    ({ language }) => language === "curl",
  );
  return sample?.code ?? "";
};
