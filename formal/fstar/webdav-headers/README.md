# F* models of the WebDAV header and path parsing

Refinement-typed models of `packages/webdav/src/headers.ts`, `paths.ts` and the parsing parts of
`handler.ts`, checked with F* 2025.12.15 and z3. Each file names the TypeScript function and lines
it models. Nothing here is extracted; `headers.test.ts`, `paths.test.ts` and `protocol.test.ts` run
the same boundaries against the real code.

| File          | Models                                                               | Result                                                                             |
| ------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `PercentPath` | `decodeURIComponent`, `encodeURIComponent`, `parseDavPath`, `hrefOf` | round trip; canonical UTF-8 only; dot names equal the URL parser's dot segments    |
| `MountPrefix` | base-path test and `slice`/`split`/`filter` in `parseDavPath`        | the test is a segment prefix; stripping leaves exactly the later segments          |
| `EntityTags`  | `parseEntityTags`, `tagMatches`, the If header's tag test            | RFC 9110 §8.8.3.2 matrix; scanner terminates; weak-by-text If tags are a deviation |
| `Numbers`     | `Number(digits)` in Range, Content-Length and Timeout                | exact below 2^53; Range `last < first` is not decided above 2^53 (fixed)           |

Run from this folder, for each file: `fstar.exe PercentPath.fst` (and the other three). Each prints
`All verification conditions discharged successfully`. A mutant that drops an overlong or surrogate
check in `PercentPath.fst` fails `decode_canonical`.

Not modelled: V8's `Date.parse` (the HTTP-date table in `headers.test.ts` pins what it accepts),
the WHATWG URL parser beyond dot segments and the `/` split, the Latin-1 decoding of header bytes,
and the If header's grammar (`if-header-cases.ts` holds a grammar oracle for it).
