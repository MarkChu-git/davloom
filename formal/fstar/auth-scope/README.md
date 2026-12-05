# F\* models: scope containment and arithmetic

Run each file with F\* 2025.12.15 and z3: `fstar.exe Scope.fst` (the same for the others). Every
file starts with the TypeScript functions it models and the lemmas it proves.

| File         | Models                                                                         |
| ------------ | ------------------------------------------------------------------------------ |
| `Scope.fst`  | `isWithin`, `relationOf`, the listing filter of `scopeStorage`                 |
| `Policy.fst` | `authorize` and `authorize_scoped` (permission lattice, COPY and MOVE)         |
| `Keys.fst`   | `pathKey`, the lock table's `strictlyUnder` range, `parseScope`                |
| `Arith.fst`  | sign-in lockout (`attempts.take`), lock expiry, the step-up window, key expiry |
| `Quota.fst`  | the Durable Object byte counter under PUT, DELETE, COPY and MOVE               |

Finding: `POST /api/keys` accepts `expiresInDays` up to 3650, but Better Auth's API Key plugin caps
a key at 365 days, so 366 to 3650 days answered 500. Fixed in `packages/auth/src/auth.ts`
(`keyExpiration.maxExpiresIn`) with a test in `apps/api/src/app.test.ts`.

Tests generated from the models: `packages/core/src/scope.test.ts` (relation against a text
oracle) and `packages/auth/src/attempts.test.ts` (random attempt times against `take_row`).
