# Model checking the website's implicit state machines (apps/site)

> **Out of date for the hero.** On 2026-12-06 `HeroLight.tsx` was replaced by React Bits' `LightRays` (`apps/site/src/effects/LightRays.tsx`, as published). The HeroLight models and findings below describe the old component, not the code now in the site.

TLA+ models of the state machines that the website's code never names: the redirect of the
inline language script, the first-paint colour mode, the search palette, the phone menu, the
WebGL hero light, and the build. Each model says which lines it follows and what it leaves
out. Every property has a mutant (a copy of the model with one guard removed) that TLC must
reject, so a pass is not vacuous. Where TLC found a violation in the real design, the trace was
checked against the code, and for six of them against the production build in a real
Chromium (scratch scripts outside the repo).

Tool: TLC 2.19 (`tla2tools.jar`), Java 21. Nothing in `apps/` or `packages/` was changed.

## Run

```
export TLA2TOOLS=/path/to/tla2tools.jar      # run.sh defaults to the copy used for this pass
formal/site/run.sh Language.tla Language.cfg # one model
formal/site/run_all.sh                       # every model and finding, with the table below (FAST=1 skips the 3 slowest)
formal/site/mutants/check.sh                 # every mutant must be KILLED (or HOLDS, for a proposed fix)
python3 formal/site/mutants/gen.py           # regenerate the mutants from mutants.def.py
```

`-workers 2` everywhere (shared machine). `HeroLight.cfg` takes about a minute, `HeroLight_live.cfg`
about a minute and a half; everything else takes seconds.

## Machines, properties, results

Counts are `states generated / distinct`, search depth, wall seconds, measured by `run_all.sh`
on 4 shared cores. PASS = no error in the bounded model; FINDING = TLC found the violation named
in the Result column (see "Findings" for what each one means in the code).

| Machine       | Config                              | Result                                    | States (generated/distinct) | Depth | Seconds |
| ------------- | ----------------------------------- | ----------------------------------------- | --------------------------- | ----- | ------- |
| Language      | `Language.cfg`                      | PASS                                      | 1498/676                    | 14    | 1       |
| Language      | `Language_settles.cfg`              | PASS                                      | 1498/676                    | 14    | 1       |
| Language      | `Language_plainclick.cfg`           | PASS                                      | 978/451                     | 14    | 1       |
| Language      | `Language_anchor_fixed.cfg`         | PASS                                      | 1438/646                    | 14    | 1       |
| Language      | `Language_anchor.cfg`               | FINDING: `AnchorMatchesPage` violated     | 576/355                     | 8     | 1       |
| Language      | `Language_newtab.cfg`               | FINDING: `IntentHonoured` violated        | 619/371                     | 8     | 0       |
| Language      | `Language_nostorage.cfg`            | FINDING: `IntentHonoured` violated        | 844/448                     | 8     | 1       |
| Language      | `Language_doomed.cfg`               | FINDING: `NoDoomedHydration` violated     | 30/30                       | 3     | 1       |
| Appearance    | `Appearance.cfg`                    | PASS                                      | 1326/404                    | 10    | 1       |
| Appearance    | `Appearance_nostorage.cfg`          | PASS                                      | 1098/354                    | 10    | 1       |
| Appearance    | `Appearance_crosstab_fixed.cfg`     | PASS                                      | 3484/726                    | 11    | 1       |
| Appearance    | `Appearance_crosstab.cfg`           | FINDING: `StoreMatchesDisplay` violated   | 3185/1129                   | 7     | 1       |
| Appearance    | `Appearance_crosstab_deadclick.cfg` | FINDING: `NoDeadClick` violated           | 10618/3038                  | 9     | 1       |
| Appearance    | `Appearance_glyph.cfg`              | FINDING: `NoWrongGlyph` violated          | 46/39                       | 3     | 1       |
| Appearance    | `Appearance_glyph_fixed.cfg`        | PASS                                      | 826/254                     | 9     | 1       |
| SearchPalette | `SearchPalette.cfg`                 | PASS                                      | 22452/3325                  | 13    | 1       |
| SearchPalette | `SearchPalette_deadshortcut.cfg`    | FINDING: `NoDeadShortcut` violated        | 2440/600                    | 7     | 1       |
| NavMenu       | `NavMenu.cfg`                       | PASS                                      | 583/228                     | 6     | 1       |
| NavMenu       | `NavMenu_fixed.cfg`                 | PASS                                      | 471/179                     | 6     | 0       |
| NavMenu       | `NavMenu_back.cfg`                  | FINDING: `OpenOnlyWhereOpened` violated   | 57/44                       | 5     | 1       |
| NavMenu       | `NavMenu_moving.cfg`                | FINDING: `MovingCloses` violated          | 61/47                       | 5     | 1       |
| NavMenu       | `NavMenu_samepage.cfg`              | FINDING: `LinkToSamePageCloses` violated  | 25/24                       | 5     | 1       |
| Build         | `Build.cfg`                         | PASS                                      | 212/86                      | 13    | 1       |
| Build         | `Build_deploy.cfg`                  | FINDING: `NothingPartialShipped` violated | 37/20                       | 7     | 0       |
| HeroLight     | `HeroLight_flicker.cfg`             | FINDING: `NoBlankFrame` violated          | 56796/25962                 | 8     | 2       |
| HeroLight     | `HeroLight_anyblank.cfg`            | FINDING: `NoBlankFrameAny` violated       | 59168/27040                 | 8     | 2       |
| HeroLight     | `HeroLight.cfg`                     | PASS                                      | 9961835/3665466             | 38    | 38      |
| HeroLight     | `HeroLight_fixed.cfg`               | PASS                                      | 7765865/2814552             | 37    | 32      |
| HeroLight     | `HeroLight_live.cfg`                | PASS                                      | 47755/19877                 | 21    | 144     |

Mutation check: `mutants/check.sh` runs 35 mutants (about 1.5 minutes); 34 are KILLED, each by the
property named in `mutants/MANIFEST.tsv`. `Build_G1_deployGate` is a deliberate HOLDS (a fix variant that
must pass), not a survivor. Last full run: 2026-12-05.

The rows marked FINDING are expected violations: each is a real behaviour of the site traced in the code,
or a deliberately loose variant (see "Findings"). `HeroLight_live` is bounded to `MaxOps=1`; `MaxOps=2`
did not finish within 10 minutes, so liveness there is unchecked.

## Findings

Classification: REAL = traced in the code and reproduced or confirmed in the production build;
ACCEPTED = real behaviour that the code or its comments already choose; TOO LOOSE = the first
model was looser than the code and was tightened (listed in the next section).

### REAL

1. **The language redirect keeps the URL fragment as it is** (`Language_anchor.cfg`,
   `AnchorMatchesPage`). `applyLanguage` ends with
   `location.replace(target + location.search + location.hash)` (locale.ts:67), but 52 of the 55
   headings of the site have a different id in Chinese (`headingSlug` only keeps `a-z0-9`;
   scratch script `site-anchors/run.ts`: `{ same: 3, diff: 52 }`). Steps: a reader whose stored
   language (or browser) is Chinese opens `/docs/quickstart#how-it-fits-together` from a shared
   link or a search result; the script sends them to `/zh/docs/quickstart#how-it-fits-together`,
   an id that page does not have, so it opens at the top. The reverse works the same way
   (`/zh/docs/x#section-2` with stored English). The switcher maps the fragment
   (`anchorAcross`, LanguageSwitch.tsx:23-27); the script cannot, because it runs before any module.
   `Language_anchor_fixed.cfg` (`RedirectMapsHash = TRUE`) passes. Fix: make the headings' ids the
   same in both languages (use the English heading's id at the same index for the Chinese page), or
   on mount, when `location.hash` names no element, try `anchorAcross` from the other language and
   `history.replaceState`.
2. **A language opened in a new tab is bounced back** (`Language_newtab.cfg`, `IntentHonoured`).
   Astryx's `DropdownMenuItem` does not call the item's `onClick` for a modified click, and a
   middle click is only `auxclick` (DropdownMenuItem.tsx:222-237, 248-258), so `rememberLanguage`
   never runs; the new tab loads `/zh/...` and the script, with the old stored choice (or the
   browser's language), redirects it back. Reproduced in Chromium on the production build
   (`site-newtab/run.mjs`): stored `en`, Ctrl+click and middle-click on "简体中文" both end at
   `/docs/quickstart`. Fix: put the choice in the link (`?lang=zh-CN`, which the inline script
   stores and strips) or write it on `pointerdown`/`mousedown`, which fires for every button.
3. **The theme toggle's glyph shows the browser's scheme, not the page's, until hydration, then
   animates** (`Appearance_glyph.cfg`, `NoWrongGlyph`). The prerender and the first client render
   use look `"auto"` (appearance.ts:36-41 serves "system"), which the CSS resolves with
   `@media (prefers-color-scheme)` and not with `<html data-theme>` (ThemeToggle.tsx:16-35). Steps:
   stored mode `light`, browser `dark`: the page is light (the inline script) and the glyph is the
   moon; after hydration the store says `light` and the glyph runs its 500 ms transition to the
   sun, on every page load. Reproduced in Chromium (`site-glyph/run.mjs`: transform
   `matrix(1.7,...)` at first paint, 16 ms samples from 1.59 down to 1.03 after `data-hydrated`).
   `Appearance_glyph_fixed.cfg` (glyph follows the page) passes. Fix: key the three `*Auto` looks
   on `html[data-theme]` as well as the media query.
4. **A canvas resize while the loop runs is painted blank** (`HeroLight_flicker.cfg`,
   `NoBlankFrame`). `resize()` sets `canvas.width` (which clears the WebGL buffer) and draws only
   `if (frameId === 0)` (HeroLight.tsx:258-261). While the loop runs `frameId` is not 0, and
   ResizeObserver callbacks run after the animation-frame callbacks of the same frame, so the
   frame is painted with the cleared buffer; the next tick draws again. Steps: the box changes size
   (a font loads and the hero reflows, a rotation, a split view) while the light is on screen:
   one frame without light. The window `resize` event path is fine (it runs before rAF).
   Reproduced in Chromium with a minimal page that has the same structure
   (`site-flicker/run.mjs`: with the code's rule 180 of 180 screencast frames are blank when the
   box changes size every frame; drawing at once makes 0 of 180 blank). It is one frame per size
   change in the real page, so cosmetic. `HeroLight_fixed.cfg` (`DrawOnResizeAlways`) passes.
   Fix: draw unconditionally at the end of `resize()`.
5. **Following a menu link to the page already shown leaves the phone menu open**
   (`NavMenu_samepage.cfg`, `LinkToSamePageCloses`). `isOpen = menuPath === path` and the pathname
   does not change; Astryx's Popover closes only on light dismiss. Reproduced in Chromium at 390 px
   (`site-newtab/menu3.mjs`). Cosmetic. Fix: close on any navigation, e.g. key the state on the
   router's location key instead of the pathname.
6. **Another tab's mode choice is applied by accident** (`Appearance_crosstab.cfg`,
   `StoreMatchesDisplay`; consequence `Appearance_crosstab_deadclick.cfg`, `NoDeadClick`). Nothing
   listens to the `storage` event. The inline script's MutationObserver re-applies whatever is in
   storage whenever `<html>`'s `style` or `data-theme` change, and those change when a Dialog locks
   scroll (Astryx `useScrollLock` writes `documentElement.style`, rootScrollStyles.ts:93-135; the
   search palette is a dialog). Steps: tab A and B show light; A toggles to dark (storage = dark);
   in B, press Ctrl+K: B's page turns dark, but B's store and glyph still say light, so B's next
   toggle click changes nothing on screen. From code reading and the model only (a two-tab browser
   run was not done). `Appearance_crosstab_fixed.cfg` (a `storage` listener that updates the store
   and `<html>`) passes.

### ACCEPTED (documented or chosen by the code)

- **The language script's stored choice beats the address** (`Language.cfg` passes `StoredWins`;
  locale.ts doc comment, 41-45). A stored `en` reader who opens a `/zh/...` link is sent to the
  English page; a reader with nothing stored and a non-Chinese browser is never moved
  (`NeverTurnedAway`, passes).
- **Without storage a plain switcher click does not survive a reload** (`Language_nostorage.cfg`,
  store.ts:5 "lasts as long as the page's address").
- **The page being replaced can hydrate and set `data-hydrated`** (`Language_doomed.cfg`):
  `location.replace` navigates asynchronously; module scripts already parsed may still run. Nothing
  in the product depends on it; a test that waits for `data-hydrated` right after `goto` of a URL
  that redirects can see the old document (commit 9a19367 addressed the tests).
- **After the search chunk fails, "/" and Ctrl+K are swallowed for nothing and the failure is
  final** (`SearchPalette_deadshortcut.cfg`, `NoDeadShortcut`; `DeadIsFinal` passes).
  `lazyOptional` turns a rejected import into a palette that renders nothing and React.lazy keeps
  that for the page's life, even if the network comes back; `isSearching` stays true. The page
  stands (searchFailure.test.tsx). `void loadSearchPalette()` on hover/focus also leaves an
  unhandled rejection in the console. Fix, if wanted: not call `preventDefault` once the chunk is
  known to be dead, and retry the import on the next request.
- **A deploy ships whatever `dist/client` holds** (`Build_deploy.cfg`, `NothingPartialShipped`).
  A failed `vite build` (the prerender fails on one page: `failOnError` defaults to true) leaves
  assets and some pages and no sitemap; a failed `seo.ts` leaves all pages and no sitemap, llms.txt
  or llms-full.txt. `bun run build` exits non-zero in both, but no CI job deploys the site and
  nothing stops `wrangler deploy` after a failed build. Gate: deploy only from a build that
  exited 0 (`mutants/Build_G1_deployGate` shows the gate holds the property). The step order
  itself is right: `SuccessIsComplete` and `Terminates` pass, and three reorderings each break it.
  A check at HEAD (`site-pages/run.ts`) found the prerendered page set and the sitemap set both
  have 82 addresses and are equal; the existing `dist/client` has 82 sitemap URLs, 84 HTML files
  (the two 404 pages are the extra ones) and no URL without a file.
- **One blank frame after a context restore while the box is off-screen**
  (`HeroLight_anyblank.cfg`, `NoBlankFrameAny`): the restored buffer stays cleared until the
  IntersectionObserver wakes the loop; the first frame back on screen is blank. Rare and one frame.
- `tick()`'s own `canRun()` check is redundant with the event handlers: a mutant that drops it was
  not distinguishable in the model (the handlers `sleep()` first), so it is not claimed as a
  guard.

### Models of the design that pass (no violation)

- The redirect is one hop and ends (`HopsBounded`, `Settles`, a stored choice always wins,
  `NeverTurnedAway`), also with the 404 pages, which are just another page of a language.
- No flash of the wrong theme in one tab: with a stored mode, every paint shows it, through
  hydration (which renders mode "system" and removes `data-theme`) and the toggle
  (`NoFlash`, `Quiesces`, `NoDeadClick`, `StoreMatchesDisplay`).
- Search: one keydown listener while a shell is mounted and none after, "/" left alone in a field
  or with a modifier, the palette is shown once its chunk loaded (`ShortcutOpens`).
- HeroLight: never two frames in flight for one attachment, `frameId` always agrees with the
  frames really pending, nothing of an attachment survives its cleanup (frame, listeners, canvas,
  context), at most one canvas and one set of listeners at a time across StrictMode's
  mount/unmount/mount, a context restore never resumes a program built before the loss, the loop
  stops when the document is hidden or the box is off-screen and resumes when visible and after a
  restore.
- Build order: `build:api` before `vite build` before `seo.ts` leaves pages and sitemap of one spec.

## Where the first models were too loose (and what was tightened)

- Appearance: two toggle clicks without a frame between them are not a "dead click" (a human cannot
  click twice in 16 ms): `Toggle` needs the previous one painted. A toggle re-renders `<Theme>` in
  the same task (useSyncExternalStore is synchronous), so `Toggle` sets `rendered` and `data-theme`
  at once. `Rerender` is enabled after hydration even when the mode does not change.
- HeroLight: browser events are delivered in order (a second context loss cannot be delivered
  before the earlier restore), so the loss/restore events are a queue; a restore needs the loss
  event to have been cancelled in this loss; `visibilitychange` runs in the task that changes
  `document.hidden`, so no frame begins before it; `cancelAnimationFrame` also cancels a callback
  already due in the current frame; the blank-frame property only counts a buffer a resize cleared
  while the loop was running (a restore while off-screen is its own, accepted case). Found by TLC
  as deadlocks and false violations: `NextGen` first picked a used generation.
- NavMenu: **the first finding was refuted by the browser.** The model (SiteShell keeps
  `menuPath` across two pages of the same route, `isOpen = menuPath === path`) says open on A,
  go to B, Back to A reopens the menu (`NavMenu_back.cfg`, `NavMenu_moving.cfg`: they still fail,
  as the code's own logic). In Chromium on the production build the menu does **not** reopen
  (`site-newtab/menu.mjs`, `menu2.mjs`): the same SiteShell instance survives (same DOM node, no
  document load) but something clears `menuPath` on navigation, most likely Astryx's Popover
  reporting `onOpenChange(false)` from the browser's own popover light dismiss. So this is not
  reported as a bug; `NavMenu_fixed.cfg` is the behaviour observed, and the model's
  `OpenOnlyWhereOpened` is the guard that would fail if Astryx stopped doing that.

## What the models do not prove (gaps)

- **Bounded.** Language: 3 user actions. Appearance: 4-5 environment actions. SearchPalette: 6.
  NavMenu: 5 actions, 3 pages. HeroLight safety: 2 attachments (StrictMode's pair; a third mount
  is the same shape), 4 environment actions; HeroLight liveness: **1** environment action only (2
  did not finish in 10 minutes on the shared cores). A pass is for that bound.
- **The browser is assumed.** Event order (a MutationObserver runs before paint; visibilitychange
  before the next frame; rAF, then ResizeObserver, then paint; the browser restores a context only
  after a cancelled loss) is written into the models. Findings 3, 4 and 5 were checked in Chromium
  158 (headless, SwiftShader); Firefox and WebKit were not.
- **Astryx and React internals are black boxes**: CommandPalette focus return and focus trap, the
  Popover/DropdownMenu internals, `<Theme>`'s layout effect, TanStack Router's choice to keep a
  route component mounted. **Focus return of the search palette is not modelled at all.**
- **HeroLight**: shaders, uniforms, scene maths, pointer, scheme observer, reduced motion and
  `lastMs` are not modelled; only what decides whether a frame is scheduled or drawn.
- **One tab** everywhere except the appearance cross-tab case. Language storage changes in another
  tab matter only at the next load, which the script handles.
- **Hydration phases** are modelled only as far as they order the two inline scripts, the first
  paint, the theme, and `data-hydrated` (Appearance, Language); a hydration mismatch (React error 418) and its recovery are not. The router's 404 handling is not a model of its own: the
  prerendered `404.html` and `zh/404.html`, the `/{-$locale}/$` catch-all and the root
  `notFoundComponent` were read, and the 404 pages are one more page of a language in `Language`.
- **Build**: `emptyOutDir` clearing `dist/client` at the start of the client build is assumed,
  not run (builds were not allowed). The page set equality was checked by importing the real
  modules, not by building. Two builds at once, or a change to the sources while a build runs,
  are not modelled.
- TLC does not check the Chinese/English text, CSS or any visual outcome; findings 3 and 4 rest on
  the Chromium runs, not on TLC.
