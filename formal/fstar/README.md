# F\* models

Refinement-type proofs of the encodings and arithmetic that the storage layer relies on, checked
with F\* and z3. They hold what the TLA+ models leave out: byte and key arithmetic, with no
concurrency. Each file's header names the TypeScript function and line it models and lists what it
proves and what it does not model.

Run one with `fstar.exe storage/<File>.fst`; each prints `All verification conditions discharged
successfully`. F\* 2025.12.15 was used. Nothing here is part of `bun run check`.

| File                      | Models                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------- |
| `storage/KeyEncoding.fst` | `fileKey`, `markerKey`, `pathOfKey`: injective, prefix faithful, disjoint subtrees |
| `storage/RangeScan.fst`   | the SQL property store's `path >= key/ AND path < key0`, `substr`, UTF-8 vs UTF-16 |
| `storage/Chunks.fst`      | the Durable Object's chunk writer and range reader, R2 parts, S3 part counts       |
| `storage/MoveJournal.fst` | the key rewrite of a collection move, and the resume at every stopping point       |

## Result

Proved with no bug found: key encoding, the range scan, chunking and part arithmetic for every body
size and read range, and the move journal's resume as a pure function of the recorded state.

One finding came from reading the code around the models, not from a proof: a path named like an
`Object.prototype` key (`__proto__`) lost its dead properties, because the answer of `properties()`
was built by assignment. `storage-contract.ts` and `handler.test.ts` hold the cases.

Mutants that make each file fail (change `0` to `1` in the range bound, drop the `/` check from
`valid_name`, shift `from` by one in the reader, drop the property move from the resume) were run by
hand and each fails the proof.

Not modelled: concurrent edits (see `../storage`), what S3 and R2 do inside one request, the
`@aws-sdk/lib-storage` upload loop (only its limits are checked), and ordering of listings.
