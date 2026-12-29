# Management API

The Dashboard talks to Davloom through the management API under `/api`. Every route of it, apart from Better Auth's own routes under `/api/auth`, has a contract in `packages/schema`: the Effect Schema of the JSON body it takes, of its query parameters, and of its answer. The API decodes each request body with that schema and encodes each answer through it, and the OpenAPI document is generated from the same schemas, so the document cannot drift from what the server does.

The [API reference](/reference) shows every route with its fields and an example request in curl, JavaScript, Python and Go. This page explains what they share.

## Calling the API

Sign in once and send the session cookie with every request. A request that changes something also needs an `origin` header with the address of your instance and `content-type: application/json`, even when it has no body; without them it answers `403` with `cross_site` or `415` with `unsupported_media_type`.

This creates an API Key, lists files with it over WebDAV, and revokes it:

```sh
export DAVLOOM_URL=https://files.example.com

# 1. Sign in. The session cookie goes into jar.txt.
curl -c jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -d '{"username":"owner","password":"…"}' "$DAVLOOM_URL/api/auth/sign-in/username"

# 2. Create an API Key that can only read, for 30 days. Its secret is shown only in this answer.
curl -b jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -d '{"name":"Backup script","access":"read-only","expiresInDays":30}' "$DAVLOOM_URL/api/keys"
# {"id":"ZwtQ9XVyNGFmqsqNxzyy2fTrx2WZ6zuh","key":"dav_…"}

# 3. Use the key as the password of a WebDAV client. The username can be anything.
export DAVLOOM_KEY=dav_…
curl -u "backup:$DAVLOOM_KEY" -X PROPFIND -H 'depth: 1' "$DAVLOOM_URL/dav/files/"

# 4. Revoke the key by its id.
curl -b jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -X DELETE "$DAVLOOM_URL/api/keys/ZwtQ9XVyNGFmqsqNxzyy2fTrx2WZ6zuh"
```

The same sign-in from JavaScript, listing the keys. It runs on Node.js and Bun:

```js
const base = process.env.DAVLOOM_URL;
let cookie = "";

const api = async (method, path, body) => {
  const response = await fetch(base + path, {
    method,
    headers: { cookie, origin: base, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${answer.error?.code ?? response.status}`);
  const set = response.headers.getSetCookie();
  if (set.length > 0) cookie = set.map((line) => line.split(";")[0]).join("; ");
  return answer;
};

await api("POST", "/api/auth/sign-in/username", {
  username: "owner",
  password: process.env.DAVLOOM_PASSWORD,
});
for (const key of await api("GET", "/api/keys")) {
  console.log(key.name, key.access, key.expiresAt ?? "never expires");
}
```

With two-step verification on, signing in with a password alone does not give a session.

## Getting the OpenAPI document

`GET /api/openapi.json` answers the OpenAPI 3.1 document. It needs a session, like every other route that is not public, so sign in first and send the session cookie:

```sh
# Sign in; the cookie jar keeps the session cookie.
curl -c jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -d '{"username":"owner","password":"…"}' "$DAVLOOM_URL/api/auth/sign-in/username"

# Read the document.
curl -b jar.txt "$DAVLOOM_URL/api/openapi.json" > davloom-openapi.json
```

A signed-in browser can also open `/api/openapi.json` directly. The document's schemas are JSON Schema draft 2020-12, the dialect OpenAPI 3.1 uses, with every named schema under `components/schemas`. A route without a session answers `401` with the code `unauthorized`; the document marks the public routes, such as registration, with an empty `security`.

Without a running instance, the same document comes from the code, run from `packages/schema`:

```sh
bun -e 'import { openApiDocument } from "./src/index.ts"; console.log(JSON.stringify(openApiDocument("dev"), null, 2))'
```

`apps/api/src/app.test.ts` checks in CI that every `/api` route of the app has a contract and appears in the document, and that the served document is the generated one.

## Errors

Every refusal answers JSON of the shape `{ "error": { "code": "…", "message": "…", "reason": "…", "issues": [ … ] } }`, where only `code` is always present. The code is machine-readable and stable. `message` explains the refusal in English where the server has words for it. `reason`, also machine-readable and stable, says why `username_refused`, `password_refused` or `email_refused` refused the field: `too_short`, `too_long`, `compromised` (the password appears in known breaches), `taken`, `invalid_characters` (a username with characters other than letters, digits, `_` and `.`) or `invalid`. A client translates the code and the reason, and falls back to `message` or its own words for a reason it does not know.

For example, a name that is a number:

```sh
curl -i -b jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \
  -d '{"name":5}' "$DAVLOOM_URL/api/keys"
```

```json
{
  "error": {
    "code": "invalid_body",
    "message": "name: Expected string",
    "issues": [{ "path": ["name"], "message": "Expected string" }]
  }
}
```

| Status | Code                     | When                                                                                                                                                                                                  |
| ------ | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `invalid_json`           | The body is not JSON. An empty body reads as `{}`.                                                                                                                                                    |
| 422    | `invalid_body`           | The body or the query is JSON of the wrong shape, such as a number where a string belongs. `issues` lists each place as `{ path, message }`, with `path` the keys and indexes that lead to the value. |
| 400    | `invalid_input`          | The value has the right type, but the service refuses it, such as an empty name or an unknown access level.                                                                                           |
| 401    | `unauthorized`           | No session.                                                                                                                                                                                           |
| 403    | `cross_site`             | A request that changes something without an `origin` header naming the instance.                                                                                                                      |
| 415    | `unsupported_media_type` | A request that changes something without `content-type: application/json`.                                                                                                                            |
| 403    | `verification_required`  | A step-up action without a recent verification; `POST /api/verify` proves presence again.                                                                                                             |

These codes belong to particular routes:

| Status | Code                  | When                                                                              |
| ------ | --------------------- | --------------------------------------------------------------------------------- |
| 403    | `setup_token_invalid` | Registration or an import without the instance's setup token, when it has one.    |
| 400    | `wrong_password`      | `POST /api/verify` with a wrong password.                                         |
| 400    | `code_required`       | Two-step verification is on, and `POST /api/verify` had no `code`.                |
| 400    | `wrong_code`          | `POST /api/verify` with a wrong `code`.                                           |
| 429    | `verification_locked` | Too many wrong attempts at `POST /api/verify`; it opens again after 15 minutes.   |
| 404    | `not_found`           | No key, backend or Mount has the id in the address.                               |
| 409    | `name_taken`          | Another item of the same kind already has the name.                               |
| 409    | `mount_in_use`        | An API Key is limited to the Mount; revoke the key first.                         |
| 409    | `backend_in_use`      | A Mount still publishes the backend; remove the Mount first.                      |
| 409    | `backend_not_empty`   | The backend still holds files that removing it would delete.                      |
| 503    | `backend_unavailable` | The backend did not answer.                                                       |
| 409    | `registration_closed` | The instance already has an owner.                                                |
| 422    | `archive_invalid`     | The export file cannot be imported, for example because the key does not open it. |

## Typed clients

`@davloom/schema` exports every schema and the `ROUTES` table, which names each route's body, query and answer schemas. A typed client, such as an Eden Treaty client in `packages/client`, can decode the answers with the same schemas the server encodes them with. Neither package is on npm: use them from a checkout of this repository. On a page of the instance itself, as in the Dashboard, the browser sends the cookie and the origin:

```ts
import { createApiClient, jsonRequest } from "@davloom/client";

const client = createApiClient({
  fetcher: (url, init) => fetch(url, { ...jsonRequest(init), credentials: "same-origin" }),
});
const { data, error } = await client.keys.post({ name: "Laptop", access: "read-write" });
if (error === null) console.log(data.key);
```

## Audit trail

`GET /api/audit` answers the audit trail, newest first, a page at a time: `limit` takes 1 to 100 events (50 by default), and `before` takes the `next` of the page before. Each event names its action, its outcome (`success`, `failure` or `locked`), the client's address where the deployment knows it, what it acted on by a name or an id, and how many times it happened. The trail never holds a password, a key, a token or any other secret. Refused WebDAV credentials are counted per client address, key and minute, and the key appears only as the first characters Davloom shows of every key. Events are kept for 90 days; each write removes the ones that have aged out.

```sh
curl -b jar.txt "$DAVLOOM_URL/api/audit?limit=20"

# The next page: `before` is the `next` of the answer above.
curl -b jar.txt "$DAVLOOM_URL/api/audit?limit=20&before=1795507560000.16e3b961-c30b-413c-be9f-6c0b40621f75"
```
