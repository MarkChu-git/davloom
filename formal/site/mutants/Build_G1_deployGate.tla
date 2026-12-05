------------------------------ MODULE Build_G1_deployGate ------------------------------
(***************************************************************************)
(* The website's build: the order of its steps and what dist/client holds   *)
(* when each step succeeds, fails, or is skipped; and a deploy at any time. *)
(*                                                                         *)
(* Code modelled                                                           *)
(*   apps/site/package.json "build":                                       *)
(*     bun run --filter @davloom/ui build:theme                            *)
(*     && bun run build:theme && bun run build:api && vite build           *)
(*     && bun scripts/seo.ts                                               *)
(*   apps/site/scripts/openapi.ts   writes src/api/openapi.json            *)
(*   apps/site/vite.config.ts:19-34 page list from PRERENDERED_PATHS +      *)
(*        REFERENCE_PATHS (imports src/api/spec -> openapi.json) + 404s;    *)
(*        evaluated when vite starts                                       *)
(*   node_modules/@tanstack/start-plugin-core/dist/esm/prerender.js:96-118 *)
(*        one file per page; failOnError defaults to true (:118)           *)
(*   apps/site/scripts/seo.ts:6-27  sitemap.xml, llms.txt, llms-full.txt   *)
(*        written into dist/client from the same imports, unconditionally  *)
(*   apps/site/wrangler.jsonc: assets.directory = dist/client, deployed    *)
(*        by hand: no CI job deploys the site (docs/ci.md, ci.yml)         *)
(*                                                                         *)
(* Assumption (not verified by building, which was not allowed): Vite's     *)
(* default emptyOutDir clears dist/client when the client build starts.     *)
(*                                                                         *)
(* Abstractions: a "version" stands for the content of the API spec and     *)
(* documentation (what decides the page list and the sitemap); the source  *)
(* does not change during a build (it is edited between builds).            *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Plan   \* the order of the steps, as in package.json

VARIABLES
  i,          \* steps completed
  vSub,       \* inside `vite build`: "none" | "empty" | "partial"
  state,      \* "running" | "done" | "failed"
  srcV,       \* version of the API/docs sources
  jsonV,      \* version in src/api/openapi.json
  readV,      \* version vite's config loaded
  pages,      \* "none" | "partial" | "full" : the prerendered pages in dist/client
  pagesV,     \* version of those pages
  sitemapV,   \* 0 = no sitemap in dist/client, else its version
  shippedBad, \* something incomplete or inconsistent was deployed
  edits

vars == <<i, vSub, state, srcV, jsonV, readV, pages, pagesV, sitemapV, shippedBad, edits>>

\* The deploy ships dist/client as it is. A site is complete when every page is there and the
\* sitemap, llms.txt and the pages are of one version.
Complete == pages = "full" /\ sitemapV = pagesV

Init ==
  /\ i = 0 /\ vSub = "none" /\ state = "running"
  /\ srcV = 1 /\ jsonV = 1 /\ readV = 1
  /\ pages = "full" /\ pagesV = 1 /\ sitemapV = 1       \* an earlier good build is in dist
  /\ shippedBad = FALSE /\ edits = 0

\* package.json "build": theme, api, vite, seo (the first `build:theme` of @davloom/ui is the same
\* "theme" step: it touches no file the pages or the sitemap are made from).
RealPlan == <<"theme", "api", "vite", "seo">>

Step(s) == Plan[i + 1] = s

\* The step may fail (exit code != 0): `&&` stops the chain, dist stays as it is.
Fail == /\ state = "running" /\ i < Len(Plan) /\ state' = "failed"
        /\ UNCHANGED <<i, vSub, srcV, jsonV, readV, pages, pagesV, sitemapV, shippedBad, edits>>

Theme == /\ state = "running" /\ i < Len(Plan) /\ Step("theme")
         /\ i' = i + 1
         /\ UNCHANGED <<state, vSub, srcV, jsonV, readV, pages, pagesV, sitemapV, shippedBad, edits>>

Api == /\ state = "running" /\ i < Len(Plan) /\ Step("api")
       /\ jsonV' = srcV /\ i' = i + 1
       /\ UNCHANGED <<state, vSub, srcV, readV, pages, pagesV, sitemapV, shippedBad, edits>>

\* vite build: loads the config (page list from openapi.json now), clears dist/client, builds
\* the assets; then prerenders page by page. Modelled as three steps so a failure can fall
\* between them.
ViteStart == /\ state = "running" /\ i < Len(Plan) /\ Step("vite") /\ vSub = "none"
             /\ readV' = jsonV /\ vSub' = "empty"
             /\ pages' = "empty" /\ sitemapV' = 0       \* emptyOutDir: the sitemap goes too
             /\ UNCHANGED <<i, state, srcV, jsonV, pagesV, shippedBad, edits>>
VitePartial == /\ state = "running" /\ i < Len(Plan) /\ Step("vite") /\ vSub = "empty"
               /\ pages' = "partial" /\ pagesV' = readV /\ vSub' = "partial"
               /\ UNCHANGED <<i, state, srcV, jsonV, readV, sitemapV, shippedBad, edits>>
ViteDone == /\ state = "running" /\ i < Len(Plan) /\ Step("vite") /\ vSub = "partial"
            /\ pages' = "full" /\ vSub' = "none" /\ i' = i + 1
            /\ UNCHANGED <<state, srcV, jsonV, readV, pagesV, sitemapV, shippedBad, edits>>

Seo == /\ state = "running" /\ i < Len(Plan) /\ Step("seo")
       /\ sitemapV' = jsonV /\ i' = i + 1
       /\ UNCHANGED <<state, vSub, srcV, jsonV, readV, pages, pagesV, shippedBad, edits>>

Finish == /\ state = "running" /\ i = Len(Plan) /\ state' = "done"
          /\ UNCHANGED <<i, vSub, srcV, jsonV, readV, pages, pagesV, sitemapV, shippedBad, edits>>

\* Between builds the sources change and a new build starts.
EditAndRebuild == /\ state \in {"done", "failed"} /\ edits < 1
                  /\ srcV' = 2 /\ edits' = edits + 1 /\ i' = 0 /\ vSub' = "none"
                  /\ state' = "running"
                  /\ UNCHANGED <<jsonV, readV, pages, pagesV, sitemapV, shippedBad>>

\* wrangler deploy of whatever dist/client holds.
Deploy == /\ state = "done" /\ shippedBad' = (shippedBad \/ ~Complete)
          /\ UNCHANGED <<i, vSub, state, srcV, jsonV, readV, pages, pagesV, sitemapV, edits>>

Idle == /\ state \in {"done", "failed"} /\ edits = 1 /\ UNCHANGED vars

Next == Fail \/ Theme \/ Api \/ ViteStart \/ VitePartial \/ ViteDone \/ Seo \/ Finish
        \/ EditAndRebuild \/ Deploy \/ Idle

Spec == Init /\ [][Next]_vars /\ WF_vars(Theme \/ Api \/ ViteStart \/ VitePartial \/ ViteDone \/ Seo \/ Finish)

TypeOK == /\ vSub \in {"none", "empty", "partial"} /\ state \in {"running", "done", "failed"} /\ pages \in {"none", "empty", "partial", "full"}
          /\ i \in 0..Len(Plan)

(* ---------------- properties ---------------- *)

\* A build that reports success leaves a complete, consistent dist (pages and sitemap of the
\* spec as it was when the build ran).
SuccessIsComplete == state = "done" => (Complete /\ pagesV = jsonV)

\* The chain ends: it finishes or fails, it does not hang.
Terminates == (state = "running") ~> (state \in {"done", "failed"})

\* Nothing incomplete is ever shipped, whatever happened before the deploy.
NothingPartialShipped == ~shippedBad

=========================================================================
