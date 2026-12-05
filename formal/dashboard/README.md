# Dashboard state machines: TLA+ models

Scope: `apps/web/src` (React, TanStack Router and Query) and `packages/client`. Nothing here is product code; no product file was changed. Models were checked with TLC 2.19 (`tla2tools.jar`), 2 workers, on commit `c9dec34`.

Read this first: a model is a small, hand-written picture of the code. A PASS covers the model and its constants, not the app. Every model header names the files and lines it was read from and what it leaves out. A violation is only a finding after the trace was read against the real code (section "Findings").

## Rerun

```
formal/dashboard/tlc.sh <Module> <config>      # one run, e.g. tlc.sh StepUp StepUp_pending
formal/dashboard/run-all.sh                    # every baseline config (about 2 min)
formal/dashboard/mutate.py [Module ...]        # every mutant must be KILLED (about 1 min)
```

Needs Java and `tla2tools.jar` (`TLA2TOOLS=/path/to/tla2tools.jar` overrides the default path inside `tlc.sh`, `run-all.sh`, `mutate.py`). Config names ending in `_fixed`, `_ok` or `_guarded` are the baselines that must PASS (the code as it is when it passes, or the proposed fix when the code fails). The other configs check one property each of the code as it is, so a violation names exactly one property.

## Machines

| Machine (spec) | Code modeled                                                                                                                            | Properties                                                                                                                                                                                                                                   | Real code                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `StepUp`       | `api/stepUp.ts`, `auth/StepUpDialog.tsx`, `routes/_app/_dashboard.tsx`                                                                  | `PendingHasDialog`, `NoWaitWithoutDialog` (safety); `EverySettles` (liveness: every refused request settles; WF on every step, none on mount/unmount)                                                                                        | **F1 fails**; with the fix flag all pass                                                                                                      |
| `AuthRedirect` | `_dashboard.tsx`, `auth/GoTo.tsx`, `auth/SignInPage.tsx`, `auth/useSignOut.tsx`, `api/queries.ts` (QueryCache.onError, `me`, `session`) | `NoBounceAfterSignIn`, `NoFormAfterSignIn`; liveness `SignedInReachesDashboard`, `ExpiredReachesSignIn`                                                                                                                                      | **F2 fails** (both safety); liveness passes                                                                                                   |
| `UploadQueue`  | `files/uploadStore.ts`, `api/dav.ts` `uploadFile`, `files/UploadPanel.tsx`, `FileExplorerPage.tsx` `showUploadResult`                   | `UploadingHasRow`, `DoneRowMeansDone`, `TakenAtMostOnce`, `NoDoubleSettle`, `SettledReportsAll`, `AtMostTwoInFlight`, `NoSilentOverwrite`; liveness `RowsSettle`, `BatchesSettle` (WF on every request step and on settle; step-up answered) | passes, except `NoSilentOverwrite` with colliding names (F6, documented) and liveness when the step-up dialog never answers (follows from F1) |
| `Selection`    | `FileExplorerPage.tsx` selection state, `openDelete`, move/rename, Astryx `useTableSelectionState`                                      | `ShownIsPicked`, `ConfirmOnlyPicked`, `RawIsOnScreen`                                                                                                                                                                                        | **F4 fails**; with prune all pass                                                                                                             |
| `FormDialog`   | `shell/useFormDialog.tsx`, `files/dialogs.tsx` `useSubmit`, New folder / Rename / Move / Copy `onSubmit`                                | `NoForeignClose`, `NoTypedInputDiscarded`, `FailKeepsDialog`; liveness `SavingEnds`                                                                                                                                                          | **F5 fails**; with owner check all pass                                                                                                       |
| `KeyOnce`      | `credentials/CredentialsPage.tsx` create form and `ShowOnce`, `api/queries.ts` `useCreateKey`, TanStack mutation observer               | `NoLostSecret`, `ShownAtMostOnce`, `NoDuplicateCreate`, `SecretImpliesCreated`                                                                                                                                                               | **F3 fails** `NoLostSecret`; other three pass                                                                                                 |
| `RegisterFlow` | `auth/RegisterPage.tsx`, `GoTo`, `SignInPage`                                                                                           | liveness `EndsOnDashboard`, `NotStuckSaving`, `LeavesRegister`, with and without the missing submit guard                                                                                                                                    | passes                                                                                                                                        |
| `Appearance`   | `appearance/store.ts`, `i18n/store.ts`                                                                                                  | `Converged` (tabs agree once all storage events are delivered)                                                                                                                                                                               | passes                                                                                                                                        |

`UploadQueue` fixes its drop shape: files 1 to 3 in one `startUploads` call (two workers), file 4 in a second call; names `distinct` or all equal (`collide`); file 2 optionally born failed (the 100 MB and folder-name checks). `AuthRedirect` allows two session ends. `Selection` uses two names, `FormDialog` two forms, `StepUp` two requests, `Appearance` two tabs and three modes (writes bounded by `BoundedEvents`).

## TLC results (baseline configs)

Violation rows give the length of the shortest counterexample (BFS); state counts at a violation vary between runs with 2 workers. Time is wall clock with other agents sharing the CPU.

| Config                       | Result                                   | States generated / distinct | Depth (trace states) | Seconds |
| ---------------------------- | ---------------------------------------- | --------------------------- | -------------------- | ------- |
| `Appearance_ok`              | PASS                                     | 38991 / 6564                | 13                   | 3       |
| `AuthRedirect_bounce`        | Invariant NoBounceAfterSignIn VIOLATED   | 42 / 32                     | trace 6              | 2       |
| `AuthRedirect_fixed`         | PASS                                     | 419 / 160                   | 12                   | 2       |
| `AuthRedirect_form`          | Invariant NoFormAfterSignIn VIOLATED     | 139 / 82                    | trace 7              | 2       |
| `AuthRedirect_live`          | PASS                                     | 846 / 308                   | 18                   | 2       |
| `FormDialog_fixed`           | PASS                                     | 369 / 141                   | 9                    | 3       |
| `FormDialog_foreign`         | Invariant NoForeignClose VIOLATED        | 56 / 37                     | trace 5              | 2       |
| `FormDialog_typed`           | Invariant NoTypedInputDiscarded VIOLATED | 153 / 90                    | trace 6              | 1       |
| `KeyOnce_fixed`              | PASS                                     | 7 / 5                       | 5                    | 2       |
| `KeyOnce_lost`               | Invariant NoLostSecret VIOLATED          | 9 / 7                       | trace 5              | 2       |
| `KeyOnce_ok`                 | PASS                                     | 18 / 13                     | 9                    | 1       |
| `RegisterFlow_guarded`       | PASS                                     | 45 / 35                     | 10                   | 1       |
| `RegisterFlow_nosubmitguard` | PASS                                     | 347 / 192                   | 14                   | 2       |
| `Selection_confirm`          | Invariant ConfirmOnlyPicked VIOLATED     | 774 / 216                   | trace 9              | 2       |
| `Selection_fixed`            | PASS                                     | 1269 / 228                  | 15                   | 2       |
| `Selection_raw`              | Invariant RawIsOnScreen VIOLATED         | 115 / 41                    | trace 6              | 2       |
| `Selection_shown`            | Invariant ShownIsPicked VIOLATED         | 350 / 113                   | trace 8              | 2       |
| `StepUp_fixed`               | PASS                                     | 172 / 61                    | 9                    | 2       |
| `StepUp_fixed_live`          | PASS                                     | 172 / 61                    | 9                    | 2       |
| `StepUp_live`                | Temporal property VIOLATED (liveness)    | 210 / 83                    | lasso (see run)      | 2       |
| `StepUp_nowait`              | Invariant NoWaitWithoutDialog VIOLATED   | 61 / 35                     | trace 5              | 2       |
| `StepUp_pending`             | Invariant PendingHasDialog VIOLATED      | 11 / 11                     | trace 5              | 2       |
| `UploadQueue_collide`        | Invariant NoSilentOverwrite VIOLATED     | 3410 / 1180                 | trace 10             | 2       |
| `UploadQueue_collide_ok`     | PASS                                     | 180885 / 31900              | 23                   | 27      |
| `UploadQueue_distinct`       | PASS                                     | 125537 / 25120              | 21                   | 25      |
| `UploadQueue_hang`           | Temporal property VIOLATED (liveness)    | 505987 / 96848              | lasso (see run)      | 44      |
| `UploadQueue_hang_fixedmode` | PASS                                     | 589219 / 96848              | 25                   | 59      |

## Findings

Each finding: the shortest TLC trace in plain steps, the code it was checked against, and a class. Nothing was fixed in product code.

### F1. REAL BUG: a step-up request waits forever once the Dashboard unmounts while the dialog is open (`StepUp`)

Property broken: `PendingHasDialog`, `NoWaitWithoutDialog` (safety) and `EverySettles` (liveness). Trace (`StepUp_pending`, 5 states):

1. A step-up action (Delete, replacing upload, creating a key, a Settings change) is refused with 403 `verification_required`. `requestStepUp()` sets the module variable `pending` and the dialog opens (`stepUp.ts:36`, `StepUpDialog.tsx:163-175`).
2. Before the person answers, `/api/me` answers 401 (session ended elsewhere, found by a window-focus refetch or by any 401, `queries.ts:86-93`). `DashboardLayout` returns `<GoTo/>` instead of the shell (`_dashboard.tsx:63-65`), so `<StepUpDialog/>` unmounts. Its cleanup only clears `handler` (`stepUp.ts:20-25`); the promise `pending` is never settled, and `pending` is never cleared.
3. The person signs in again. This is a router navigation, not a page load, so the module state survives. A new `StepUpDialog` mounts and installs a handler.
4. Any later step-up action calls `requestStepUp()`, which returns the old `pending` (`??=`, `stepUp.ts:36`). No dialog opens and the request never settles: a spinner on Delete, on a replacing upload row (the batch never settles either, `UploadQueue_hang`), on Create key, until the page is reloaded.

Code check: `/tmp/claude-0/s/783978748665/scratchpad/dashboard-repro/stepup.ts` runs the real `stepUp.ts` under Bun: with the handler removed while a request waits, then a new handler installed, both the first and the second action print `HANGS` and the second dialog never opens. `api/stepUp.test.ts` and `auth/StepUpDialog.test.tsx` do not cover an unmount while pending.

Fix (not applied): in `StepUpDialog`'s effect cleanup call `resolve.current?.(false)`, and make the remover returned by `setStepUpHandler` clear `pending` (`StepUp_fixed` passes all four properties).

### F2. REAL BUG, cosmetic with a window of harm: signing in again can bounce back to the sign-in page (`AuthRedirect`)

Property broken: `NoBounceAfterSignIn`, `NoFormAfterSignIn`. Trace (`AuthRedirect_bounce`, 6 states; `AuthRedirect_form`, 7 states):

1. The person is on the Dashboard; `me` holds data. The session ends.
2. Some query gets 401: `QueryCache.onError` writes `session = null` and invalidates `me`; the refetch of `me` fails with 401. TanStack Query v5 keeps the old data and sets `status: "error"`. `DashboardLayout` renders `<GoTo sign-in/>` and unmounts, so `me` has no observer.
3. The person signs in within 5 minutes (before `me` is garbage-collected). `signedIn()` calls `invalidateQueries(me)`, which refetches only active queries, so it only marks `me` stale, then navigates to the Dashboard (`SignInPage.tsx:156-159`).
4. `DashboardLayout` mounts. `useQuery` still reports `status: "error"` with the 401 while it refetches, so line 63 sends the person back to `/sign-in`. If that happens within 10 s of step 2, the cached `session = null` is still fresh, the sign-in form shows again although the session is valid, and the person must sign in a second time. Later, the `me` refetch succeeds and the next visit works (`SignedInReachesDashboard` passes: it converges).

Code check: `dashboard-repro/repro.mjs` drives TanStack Query core 5.108.4 (the version in `bun.lock`) through exactly this sequence; the first render of the new observer prints `status= error fetchStatus= fetching isError= true error= 401`. When `me` never had data, or was garbage-collected, it prints `pending` and nothing bounces. Not run end to end in a browser.

Fix (not applied): `client.resetQueries({ queryKey: keys.me })` (or `removeQueries`) in `signedIn()`, or render the redirect only for `me.isError && !me.isFetching` (`AuthRedirect_fixed` passes).

### F3. REAL BUG: an API key's secret is lost when the form is closed while the create request is pending (`KeyOnce`)

Property broken: `NoLostSecret`. Trace (`KeyOnce_lost`, 5 states):

1. Credentials > Create key; fill the name; press Create (`create.mutate(...)`, `CredentialsPage.tsx:245`). The request may also wait for the step-up dialog, because `POST /api/keys` is a `credential` action (`apps/api/src/verification.ts:33`).
2. Press Cancel, the header X or Escape. The Cancel button is never disabled (`:328`); `finish()` sets `keyDialog` to undefined (`:367-375`) and the form unmounts (`:566`).
3. The server creates the key. The hook-level `onSuccess` refreshes the list, but the callback given to `mutate()`, which opens the "shown once" step, is skipped because the observer has no listener (`mutationObserver.js:158`).
4. A key exists in the list whose secret nobody saw.

Code check: `dashboard-repro/repro.mjs` part 2 (query-core 5.108.4): `hook-level onSuccess fired: true`, `per-mutate onSuccess (shows the secret) fired: false`. The same pattern shows backup codes after 2FA setup: `SecuritySection.tsx:273` (`verify.mutate(code, { onSuccess: onConfirmed })`; `DialogForm` Cancel is never disabled, `:106`) can leave two-step verification on with its backup codes never displayed. That second case is read from code, not modeled separately. `CredentialsPage.test.tsx` covers Cancel only before submit (`:508`).

Fix (not applied): disable Cancel and Escape while `create.isPending` (`KeyOnce_fixed`), or take the secret in a hook-level `onSuccess`/`mutateAsync` that writes page state.

### F4. REAL BUG, minor: a name that left the listing comes back already ticked (`Selection`)

Property broken: `ShownIsPicked`, `ConfirmOnlyPicked`, `RawIsOnScreen`. Trace (`Selection_shown`, 8 states; `Selection_confirm`, 9 states):

1. Tick `a.txt`. It disappears from the folder (another client, or the moved part of a partly failed Move, which does not clear the selection, `FileExplorerPage.tsx:534-537`, `:519-533`). The listing is read again.
2. `selected` hides the name (`:289-292`), but `selectedKeys` keeps it: Astryx's `onSelectItem` grows the raw state (`useTableSelectionState.js:95-107`), and nothing prunes it.
3. A file with that name appears again (an upload, a copy, a rename, another client). It is shown ticked, the toolbar says "1 selected", and Delete or Move acts on it with whatever else the person ticks. The confirmation names the item, so this is a surprise rather than silent data loss.

Code check: `setSelectedKeys` is called only at `:298` (Astryx), `:474`, `:536`, `:564`, `:970`; no effect prunes. `Selection_fixed` (prune on refresh) passes. Folder changes are not affected: `<FileExplorerPage key={path}>` remounts (`routes/_app/_dashboard/files.tsx:11`).

### F5. REAL BUG, minor, needs a slow request: a finishing submit closes a different dialog (`FormDialog`)

Property broken: `NoForeignClose`, `NoTypedInputDiscarded`. Trace (`FormDialog_typed`, 6 states):

1. Rename `a` to `b`; press Rename. The request and `await refresh()` are in flight (`FileExplorerPage.tsx:466-473`).
2. Press Cancel (never disabled, `dialogs.tsx:43`): `hide()` only closes; the form stays mounted and keeps saving.
3. Press New folder: the same `nameDialog` slot shows a new form (`useFormDialog.tsx:33-40`); start typing a name.
4. The rename finishes and calls `nameDialog.hide(...)`: the New folder dialog closes and the typed name is lost. The same holds for `transferDialog` (`:535-539`).

Code check: read from the code only (no scratch test: it needs a delayed server). `FormDialog_fixed` (hide only when the slot still holds the form that asked) passes.

### F6. ACCEPTED (documented): two uploads of one name both report done; the second replaces the first (`UploadQueue_collide`)

`NoSilentOverwrite` fails when names collide: the second PUT gets 412, sends again with replace, and both rows say done. `docs/security.md:37` documents that the upload first creates only and replaces after step-up. Not a lost update by accident. With distinct names the property holds.

### Passes worth knowing

- Upload queue (`UploadQueue_distinct`, `_collide_ok`): a running upload always keeps its row (Clear finished cannot hide it), a file is handed out once, at most two per drop run, `onSettled` runs once and reports every file, and every row and every batch settle, assuming each request is eventually answered and the step-up dialog is answered. There is no cancel and no retry in the code (a failed row can only be cleared and the file dropped again); XMLHttpRequest has no timeout, so one stalled request holds a worker and the batch never settles (assumption, not a proven property).
- Register double submit (`RegisterFlow_nosubmitguard`): `RegisterPage.submit` has no `isSaving` guard, so Enter twice sends two registrations and the second gets `registration_closed`; in every interleaving the person ends on the Dashboard, possibly after a pass through `/sign-in`. The guarded variant passes too. `SignInPage.submit` and `SecondStep.submit` have the same missing guard (harmless: two sessions).
- Theme and language across tabs (`Appearance_ok`): the storage listener re-reads storage, so tabs converge. A listener using `event.newValue` would not (mutant).

## Mutants

| Mutant                           | Guard removed (code line)                                                                                       | Baseline             | TLC verdict                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------- |
| `StepUp_NoShare`                 | requestStepUp always calls handler(): drops `pending ??=` (stepUp.ts:36)                                        | see `mutants.def.py` | KILLED: Temporal properties were violated [185 gen / 68 distinct]          |
| `StepUp_NoFinally`               | drops `.finally(() => pending = undefined)` (stepUp.ts:36-38)                                                   | see `mutants.def.py` | KILLED: Invariant PendingHasDialog is violated [15 gen / 11 distinct]      |
| `StepUp_NoHandlerGuard`          | drops `if (handler === undefined) return false` (stepUp.ts:33-35)                                               | see `mutants.def.py` | KILLED: Temporal properties were violated [216 gen / 85 distinct]          |
| `StepUp_NoUnmountDeny`           | the proposed fix removed again (= the shipped code): proves the fix flag matters                                | see `mutants.def.py` | KILLED: Invariant PendingHasDialog is violated [24 gen / 20 distinct]      |
| `AuthRedirect_NoReset`           | signedIn() only invalidates `me` (= shipped code); kills NoBounceAfterSignIn / NoFormAfterSignIn                | see `mutants.def.py` | KILLED: Invariant NoBounceAfterSignIn is violated [48 gen / 38 distinct]   |
| `AuthRedirect_NoInvalidateOn401` | drops `invalidateQueries(me)` in QueryCache.onError (queries.ts:92): a dead session is never noticed            | see `mutants.def.py` | KILLED: Temporal properties were violated [249 gen / 99 distinct]          |
| `AuthRedirect_NoNavigate`        | drops `navigate({href: target})` in signedIn() (SignInPage.tsx:158)                                             | see `mutants.def.py` | KILLED: Invariant NoFormAfterSignIn is violated [32 gen / 28 distinct]     |
| `AuthRedirect_NoGoTo`            | drops the `isUnauthorized -> <GoTo/>` branch (_dashboard.tsx:64-66)                                             | see `mutants.def.py` | KILLED: Temporal properties were violated [289 gen / 127 distinct]         |
| `UploadQueue_ClearAll`           | clearFinished() removes every row, also the uploading ones (uploadStore.ts:137 filter dropped)                  | see `mutants.def.py` | KILLED: Invariant UploadingHasRow is violated [20 gen / 18 distinct]       |
| `UploadQueue_NoShift`            | worker peeks instead of queue.shift(): a file is taken twice (uploadStore.ts:126)                               | see `mutants.def.py` | KILLED: Invariant TakenAtMostOnce is violated [19 gen / 17 distinct]       |
| `UploadQueue_SettleTwice`        | onSettled would run again (e.g. once per worker) instead of once after Promise.all                              | see `mutants.def.py` | KILLED: Invariant NoDoubleSettle is violated [1704 gen / 625 distinct]     |
| `UploadQueue_SettleEarly`        | Promise.race instead of Promise.all: settle after the first worker ends (uploadStore.ts:131)                    | see `mutants.def.py` | KILLED: Invariant SettledReportsAll is violated [112 gen / 66 distinct]    |
| `UploadQueue_ThreeWorkers`       | a third worker per drop breaks the 'two at a time' bound (uploadStore.ts:131)                                   | see `mutants.def.py` | KILLED: Invariant AtMostTwoInFlight is violated [132 gen / 88 distinct]    |
| `UploadQueue_RowAlwaysDone`      | a failed upload's row is written as done (uploadStore.ts:82-92)                                                 | see `mutants.def.py` | KILLED: Invariant DoneRowMeansDone is violated [14 gen / 13 distinct]      |
| `UploadQueue_WorkerNoExit`       | the worker loop never ends on an empty queue: onSettled never runs (liveness)                                   | see `mutants.def.py` | KILLED: Temporal properties were violated [39121 gen / 5452 distinct]      |
| `UploadQueue_NoStepUpWait`       | the dialog is never answered (= StepUp.tla defect): rows stay uploading forever                                 | see `mutants.def.py` | KILLED: Temporal properties were violated [505987 gen / 96848 distinct]    |
| `Selection_NoPrune`              | the raw selectedKeys keeps names that left the listing (= shipped code)                                         | see `mutants.def.py` | KILLED: Invariant RawIsOnScreen is violated [116 gen / 42 distinct]        |
| `Selection_KeepAfterDelete`      | drops setSelectedKeys(new Set()) after a delete (FileExplorerPage.tsx:564)                                      | see `mutants.def.py` | KILLED: Invariant RawIsOnScreen is violated [135 gen / 43 distinct]        |
| `KeyOnce_NoCancelGuard`          | Cancel/X/Escape closes the form while the create request is pending (= shipped code)                            | see `mutants.def.py` | KILLED: Invariant NoLostSecret is violated [9 gen / 7 distinct]            |
| `KeyOnce_NoPendingGuard`         | drops `if (create.isPending) return;` (CredentialsPage.tsx:242): double submit creates two keys                 | see `mutants.def.py` | KILLED: Invariant NoDuplicateCreate is violated [5 gen / 4 distinct]       |
| `FormDialog_NoOwnerCheck`        | hide() closes whichever form is in the slot (= shipped code)                                                    | see `mutants.def.py` | KILLED: Invariant NoForeignClose is violated [72 gen / 48 distinct]        |
| `FormDialog_FailCloses`          | a refused request also closes the dialog although the problem must stay visible                                 | see `mutants.def.py` | KILLED: Action property FailKeepsDialog is violated [19 gen / 15 distinct] |
| `Appearance_UseEventValue`       | the storage listener applies event.newValue instead of re-reading storage (store.ts:36-41)                      | see `mutants.def.py` | KILLED: Invariant Converged is violated [356 gen / 245 distinct]           |
| `RegisterFlow_NoRedirects`       | neither navigate('/') (RegisterPage.tsx:243) nor the open===false <GoTo/> (:193) exists: the page is never left | see `mutants.def.py` | KILLED: Temporal properties were violated [79 gen / 52 distinct]           |

## Mutation checks

`mutate.py` copies a spec to `mutants/<Spec>_<Name>.tla`, replaces one guard (exact text, listed in `mutants.def.py` with the code line it stands for), and runs a baseline config that PASSES on the original. "KILLED" means TLC reports a violation, so the property fails when that guard is gone and is not vacuous. The `NoUnmountDeny`, `NoReset`, `NoPrune`-like mutants put the proposed fix back to the shipped code, which also shows the fix flag is what makes the property pass. Two mutants were dropped while writing: `Selection_ModalOff` survived (the property only reads the names captured at open, so the modal assumption is not verified; it is stated in `Selection.tla`), and a first `RegisterFlow` mutant survived because removing an action from `Next` while keeping its fairness makes the behavior vacuous; it was rewritten to disable the action instead.

## What a bounded model does not prove, and gaps I could not close

- Constants are tiny (2 requests, 2 tabs, 2 names, 4 files, 2 expiries). A bug that needs more actors than that is out of reach. Properties are checked for every interleaving of the modeled steps only; React render and effect ordering, microtask versus timer order, and browser focus events are replaced by free interleaving (`RegisterFlow` makes that explicit; the others are less careful).
- TanStack Query behavior is modeled from the 5.108.4 source and two scratch runs of query-core without React (`dashboard-repro/repro.mjs`). The React binding (`useBaseQuery`, `useSyncExternalStore` timing) was not run. F2 and F3 are therefore library-level confirmations plus code reading, not browser runs.
- No end-to-end run of any finding in a browser or with the repo's test suite (CPU was shared, and the task forbade running them). F1 is the only one reproduced on the real module (`stepUp.ts`).
- Time is abstract: `staleTime` and `gcTime` are events (`SessStale`, `MeGC`), and F2's second variant depends on the 10 s window. Liveness is only claimed under the stated weak fairness; a request that never answers (XHR has no timeout, `fetch` has no abort) breaks every liveness property by assumption.
- Server behavior is a stub: PUT with `If-None-Match`, `registration_closed`, and `verification_required` are one nondeterministic step each. The real answers are not checked here (the server has its own laws in `packages/laws`).
- The modal assumption of the Delete confirmation (nothing is ticked while it is open) is stated, not verified.
- Not modeled: `useRowWindow` (a pure slice of `ordered`; selection, sort and Delete read the full list, so windowing cannot change what a bulk action acts on), search and sort, the preview query (key includes `modifiedAt`, `staleTime` 60 s: an edit within the same second may show stale text), `frame/carry.ts` and `frame/fill.ts` (DOM work around the prerendered frame), the Storage forms (`BackendForm`, `MountForm`, `MoveForm`: they use the same `mutate(vars, {onSuccess})` pattern as F3, but the form stays mounted after `hide()` because `useFormDialog` keeps its content, so the callbacks still run; only a form replaced by the next `show()` while pending would lose its toast), the Settings security dialogs (same class as F3, see there), locale resolution (`languagechange`), sign-out (`useSignOut`: `client.clear()` while the shell is mounted can send the person to `/sign-in?redirect=<page>` instead of plain `/sign-in`, which `AuthRedirect.SignOutClear` covers only as a path to the same sign-in page), the export key shown once (a state variable of the section; leaving the section before the answer arrives loses a key whose file was not yet downloaded, so no harm).
- The task statement lists "cancelled" and "retry" for uploads; neither exists in `uploadStore.ts` (states are `uploading`, `done`, `failed`; only Clear finished and a new drop).
