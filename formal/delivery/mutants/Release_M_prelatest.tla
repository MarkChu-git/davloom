---------------------------- MODULE Release_M_prelatest ----------------------------
(***************************************************************************)
(* Machine 2: the life of a release (a `v*` tag): image -> scan -> publish  *)
(* -> attest -> GitHub Release, and what the registry / `latest` hold.      *)
(*                                                                         *)
(* Models                                                                  *)
(*  .github/workflows/release.yml                                          *)
(*    :16-18  trigger: push of tags `v*` (any commit, any branch)          *)
(*    :27-30  concurrency group workflow+ref; cancel-in-progress only for  *)
(*            pull_request, a tag's run always finishes                    *)
(*    :40-81  job image (build, smoke)                                     *)
(*    :86-128 job scan: Trivy fails the job on HIGH/CRITICAL (:105-109);   *)
(*            publish `needs: [image, scan]` (:138)                        *)
(*    :158-168 push <version>-<arch>, then `buildx imagetools create` of   *)
(*            <version> and, unless the version contains `-`, `latest`     *)
(*            (:170-175)                                                   *)
(*    :177-196 attest provenance / SBOMs AFTER the tags are public         *)
(*    :198-242 job release: `gh release create` (fails if it exists)       *)
(*  .github/rulesets/*.json: both rulesets have target "branch"; the       *)
(*    repository exports NO tag ruleset, so tag creation, deletion and     *)
(*    force-moving are unrestricted for anyone with write access           *)
(*    (assumption: no tag ruleset exists on GitHub; not visible in repo).  *)
(*  docs/deployment/release.md:7-26 "Before tagging" (prose only).         *)
(*                                                                         *)
(* Abstractions: an image is identified by the commit it was built from.   *)
(* Version numbers 1..V are in semver order; Pre = versions with a `-`.    *)
(* Commits 1..C: commit 2 carries a HIGH vulnerability (Trivy fails); commit*)
(* 3 is on no branch of main (a PR-branch commit). arm64/amd64 are folded   *)
(* into one image. Artifacts retention, GHCR auth, Docker are not modelled. *)
(***************************************************************************)
(* MUTANT: the `[[ "$VERSION" != *-* ]]` guard on the `latest` tag (release.yml:174) is removed. *)
EXTENDS Naturals

CONSTANTS V, Commits, Pre, AllowRetag, Vulnerable, OffMain

VARIABLES tag,      \* tag[v] = commit the tag points to, 0 if absent
          retags,   \* number of force-moved tags
          run,      \* run[v] = [c, ph]
          pend,     \* pend[v] = pending commit or 0
          imageOf,  \* registry: imageOf[v] = commit of the image under tag v, 0 if none
          latest,   \* version that the `latest` tag points to (0 = none)
          attested, \* attested[v] = commit whose provenance was attested last
          release   \* release[v] = commit the GitHub Release was created for, 0 if none

vars == <<tag, retags, run, pend, imageOf, latest, attested, release>>
Versions == 1..V
Idle == [c |-> 0, ph |-> "idle"]

OnMain(c) == c \notin OffMain
Stable == Versions \ Pre

TypeOK ==
  /\ tag \in [Versions -> 0..Commits]
  /\ imageOf \in [Versions -> 0..Commits]
  /\ latest \in 0..V
  /\ release \in [Versions -> 0..Commits]

Init ==
  /\ tag = [v \in Versions |-> 0] /\ retags = 0
  /\ run = [v \in Versions |-> Idle] /\ pend = [v \in Versions |-> 0]
  /\ imageOf = [v \in Versions |-> 0] /\ latest = 0
  /\ attested = [v \in Versions |-> 0] /\ release = [v \in Versions |-> 0]

(* release.yml:27-30: same ref => one running, one pending; never cancelled. *)
Enqueue(v, c) ==
  IF run[v].ph = "idle"
    THEN /\ run' = [run EXCEPT ![v] = [c |-> c, ph |-> "queued"]] /\ pend' = pend
    ELSE /\ pend' = [pend EXCEPT ![v] = c] /\ run' = run

(* Anybody with write access pushes `v<n>` at a commit (release.md:19-26). *)
(* A new tag, or (AllowRetag) a force-move of an existing one.             *)
TagPush(v, c) ==
  /\ \/ tag[v] = 0
     \/ (AllowRetag /\ retags < 1 /\ tag[v] # c)
  /\ tag' = [tag EXCEPT ![v] = c]
  /\ retags' = IF tag[v] = 0 THEN retags ELSE retags + 1
  /\ Enqueue(v, c)
  /\ UNCHANGED <<imageOf, latest, attested, release>>

Finish(v) ==
  /\ IF pend[v] # 0
       THEN (run' = [run EXCEPT ![v] = [c |-> pend[v], ph |-> "queued"]]
             /\ pend' = [pend EXCEPT ![v] = 0])
       ELSE (run' = [run EXCEPT ![v] = Idle] /\ pend' = pend)

Build(v) ==
  /\ run[v].ph = "queued"
  /\ run' = [run EXCEPT ![v].ph = "image"]
  /\ UNCHANGED <<tag, retags, pend, imageOf, latest, attested, release>>

(* release.yml:105-109: a HIGH/CRITICAL finding fails the scan job, so      *)
(* publish (needs: scan) is skipped.                                        *)
Scan(v) ==
  /\ run[v].ph = "image"
  /\ IF run[v].c \in Vulnerable
       THEN Finish(v)
       ELSE (run' = [run EXCEPT ![v].ph = "scanned"] /\ pend' = pend)
  /\ UNCHANGED <<tag, retags, imageOf, latest, attested, release>>

(* release.yml:158-175 *)
Publish(v) ==
  /\ run[v].ph = "scanned"
  /\ imageOf' = [imageOf EXCEPT ![v] = run[v].c]
  /\ latest' = v
  /\ run' = [run EXCEPT ![v].ph = "published"]
  /\ UNCHANGED <<tag, retags, pend, attested, release>>

(* release.yml:177-196 may fail AFTER the image and `latest` are public. *)
Attest(v) ==
  /\ run[v].ph = "published"
  /\ \/ (/\ attested' = [attested EXCEPT ![v] = run[v].c]
         /\ run' = [run EXCEPT ![v].ph = "attested"] /\ pend' = pend)
     \/ (/\ Finish(v) /\ attested' = attested)
  /\ UNCHANGED <<tag, retags, imageOf, latest, release>>

(* release.yml:198-242: `gh release create` fails when the release exists. *)
CreateRelease(v) ==
  /\ run[v].ph = "attested"
  /\ IF release[v] = 0
       THEN (release' = [release EXCEPT ![v] = run[v].c] /\ Finish(v))
       ELSE (Finish(v) /\ release' = release)
  /\ UNCHANGED <<tag, retags, imageOf, latest, attested>>

(* A run may also fail or be cancelled at any step (timeouts, runner loss). *)
Abort(v) ==
  /\ run[v].ph # "idle"
  /\ Finish(v)
  /\ UNCHANGED <<tag, retags, imageOf, latest, attested, release>>

(* Terminal stuttering once every run is finished (no deadlock report). *)
Settled == \A v \in Versions: run[v].ph = "idle" /\ pend[v] = 0
Quiescent == Settled /\ UNCHANGED vars

Next == Quiescent \/ \E v \in Versions:
  \/ \E c \in 1..Commits: TagPush(v, c)
  \/ Build(v) \/ Scan(v) \/ Publish(v) \/ Attest(v) \/ CreateRelease(v) \/ Abort(v)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
(* R1: a published version's image never changes (tags are immutable). *)
ImageImmutable == [][\A v \in Versions: imageOf[v] # 0 => imageOf'[v] = imageOf[v]]_vars

(* R2: only commits of main are ever published. *)
OnlyMainPublished == \A v \in Versions: imageOf[v] # 0 => OnMain(imageOf[v])

(* R3: only a scanned commit is published. *)
OnlyScannedPublished == \A v \in Versions: imageOf[v] # 0 => imageOf[v] \notin Vulnerable

(* R4: a pre-release never becomes `latest`. *)
PreNeverLatest == latest \notin Pre

(* R5: `latest` is the newest stable version that was published. *)
LatestIsNewestStable ==
  latest # 0 => \A w \in Stable: imageOf[w] # 0 => w <= latest

(* R6: once all runs are finished, every public image has its GitHub Release *)
(* and attestation.                                                          *)
PublishedMeansReleased ==
  Settled => \A v \in Versions:
    imageOf[v] # 0 => (release[v] = imageOf[v] /\ attested[v] = imageOf[v])

=============================================================================
