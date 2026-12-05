\* MUTANT CL_noA1: assumption A1 dropped: a wiped object may restart while a stale snapshot still names it
\* base: ../ConfigLife.tla; expected: TLC reports NoOrphanData violated
---- MODULE CL_noA1 ------------------------------
(***************************************************************************)
(* The life of the instance configuration: backend records, Mount records, *)
(* an API Key limited to a Mount's name, the Durable Object behind a       *)
(* backend, the isolates' namespace cache, and live WebDAV traffic.        *)
(*                                                                         *)
(* Every API operation is several store calls, each atomic, and nothing    *)
(* makes the sequence atomic: D1 is not asked for a transaction.  The      *)
(* model interleaves the calls of ONE admin's concurrent requests (two     *)
(* Dashboard tabs, a retry, a script) with each other and with PUTs.       *)
(*                                                                         *)
(* Code modelled                                                           *)
(*  removeBackend  packages/core/src/backends.ts l. 65-100                 *)
(*     RB1 findBackend + mounts.list() has no mount on it     (l. 70-75)   *)
(*     RB2 release(): destroyIfEmpty() -> deleteAll(), first, for a        *)
(*         Durable Objects backend                           (l. 77-90)    *)
(*             packages/storage/src/durable-object.ts l. 689-694           *)
(*     RB3 records.backends.remove(id); a FK failure or any error is       *)
(*         reported as BackendInUse                          (l. 92-97)    *)
(*  createMount    packages/core/src/instance.ts l. 640-647, checkTarget   *)
(*     CM1 checkTarget: the backend record exists (l. 595-612)             *)
(*     CM2 records.mounts.create (UNIQUE name, FK backend)   (l. 646)      *)
(*  removeMount / renameMount   l. 652-679                                  *)
(*     X1 ensureNoKeyLimitedTo reads the keys; X2 delete / update          *)
(*  retargetMount   l. 628-636: checkTarget, then mounts.retarget          *)
(*  createKey      l. 465-489: the Mount names exist (read), then          *)
(*     identity.createApiKey (separate write)                              *)
(*  Records           packages/database/src/repositories.ts l. 112-190      *)
(*     UNIQUE(mounts.name), FOREIGN KEY mounts.backend_id (schema.ts        *)
(*     l. 206-215; D1 enforces FKs, Bun: instance.bun.ts l. 87)            *)
(*  Namespace cache  apps/api/src/app.ts l. 238-239, 463-503:              *)
(*     NAMESPACE_TTL_MS = 5 s; changeNamespace() clears the cache of the   *)
(*     isolate that served the API call only                                *)
(*  PUT  packages/webdav + durable-object.ts write(): the handler holds    *)
(*     the Storage Port it was built with for the whole request            *)
(*                                                                         *)
(* One backend kind only: Durable Objects (the one with a release step).   *)
(* Abstracted away: durations (a clock of a few ticks stands for time),    *)
(* file names, S3/R2 backends (release only drops dead properties), the    *)
(* credential cache, scoped paths inside a Mount, audit writes, default    *)
(* backend setting (it falls back to the first backend by construction).   *)
(*                                                                         *)
(* Constants (mutation switches; the real code is TRUE for each):           *)
(*   CheckKey     X1 exists (a key blocks rename/remove of its Mount)      *)
(*   FkOn         the database enforces the Mount -> backend foreign key   *)
(*   ReleaseFirst RB2 runs before the record is deleted                    *)
(*   TtlOn        a namespace snapshot expires after TTL ticks             *)
(*   Atomic       (a FIX, FALSE in the code) one operation runs its check and its write  *)
(*                with no other operation's step between them (a transaction)      *)
(*   CheckBackend CM1/RT1 check that the backend record exists                    *)
(*   UniqueOn     the UNIQUE index on mounts.name                                 *)
(*   En*          a scenario switches operations on and off, to keep each run small *)
(*   A1           assumption: a Durable Object is evicted only after every *)
(*                isolate's snapshot of it has expired (5 s TTL vs the     *)
(*                platform's idle eviction)                                *)
(***************************************************************************)
EXTENDS Integers, FiniteSets

CONSTANTS CheckKey, FkOn, ReleaseFirst, TtlOn, A1, TTL, MaxT,
          EnRB, EnCM, EnRM, EnRN, EnCK, EnRT, EnPut,   \* which operations a scenario may start
          Atomic, CheckBackend, UniqueOn

Backends == {"b1", "b2"}
Mounts   == {"m1", "m2", "m3"}
Names    == {"n1", "n2", "n3"}
Isolates == {"i1", "i2"}       \* i1 serves the admin's API calls; i2 is another isolate
None     == "none"

VARIABLES
  t,
  brec, dos, file,              \* backend records; each backend's Durable Object; has data
  mOn, mName, mBk,              \* Mount records
  kOn, kName, kBound,           \* the API Key (kBound: ghost, the Mount id the name meant at the check)
  cache,                        \* per isolate: [ok, fillT, snap]
  pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,   \* the admin's operations
  rq, rqM, rqBk, rqName, rqAcked, rqStart,   \* the PUT
  lastChangeT, staleBeyondTTL, fkErrors      \* ghosts

vars == <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
          pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
          rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

Snapshot == [m \in Mounts |-> [on |-> mOn[m], name |-> mName[m], bk |-> mBk[m]]]
NoSnap == [m \in Mounts |-> [on |-> FALSE, name |-> "n1", bk |-> "b1"]]

Init ==
  /\ t = 0 /\ brec = Backends
  /\ dos = [b \in Backends |-> "ready"] /\ file = [b \in Backends |-> FALSE]
  /\ mOn = [m \in Mounts |-> m \in {"m1", "m2"}]
  /\ mName = [m \in Mounts |-> CASE m = "m1" -> "n1" [] m = "m2" -> "n2" [] OTHER -> "n3"]
  /\ mBk = [m \in Mounts |-> CASE m = "m1" -> "b1" [] OTHER -> "b2"]
  /\ kOn = FALSE /\ kName = "n1" /\ kBound = None
  /\ cache = [i \in Isolates |-> [ok |-> FALSE, fillT |-> 0, snap |-> NoSnap]]
  /\ pcRB = "idle" /\ pcCM = "idle" /\ cmName = "n1" /\ cmBk = "b1"
  /\ pcRM = "idle" /\ rmM = "m1" /\ pcRN = "idle" /\ rnTo = "n1" /\ pcCK = "idle" /\ ckName = "n1" /\ ckSeen = None
  /\ pcRT = "idle" /\ rtTo = "b1"
  /\ rq = "idle" /\ rqM = None /\ rqBk = "b1" /\ rqName = "n1" /\ rqAcked = FALSE /\ rqStart = 0
  /\ lastChangeT = 0 /\ staleBeyondTTL = FALSE /\ fkErrors = 0

\* Atomic mode: no other operation starts while one is between its check and its write.
Free == ~Atomic \/ ~(pcRB \in {"checked", "released"} \/ pcCM = "checked" \/ pcRM = "checked"
                     \/ pcRN = "checked" \/ pcCK = "checked" \/ pcRT = "checked")

Usable(i) == cache[i].ok /\ (~TtlOn \/ t - cache[i].fillT < TTL)

\* Commit of a configuration change: the isolate that served it drops its cache.
Changed == /\ lastChangeT' = t /\ cache' = [cache EXCEPT !["i1"].ok = FALSE]

(* ----- time and cache fill ----- *)
Tick == /\ t < MaxT /\ t' = t + 1
        /\ UNCHANGED <<brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

\* openNamespace: one read of the records, which every handler of the isolate then shares.
Fill(i) == /\ EnPut /\ ~Usable(i)
           /\ cache' = [cache EXCEPT ![i] = [ok |-> TRUE, fillT |-> t, snap |-> Snapshot]]
           /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

(* ----- removeBackend(b2) ----- *)
RB1 == /\ pcRB = "idle" /\ EnRB /\ Free
       /\ IF "b2" \in brec /\ ~(\E m \in Mounts : mOn[m] /\ mBk[m] = "b2")
          THEN pcRB' = "checked" ELSE pcRB' = "done"   \* NotFound or BackendInUse
       /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

\* destroyIfEmpty(): the root holds nothing -> deleteAll() (tables gone); else BackendNotEmpty.
\* On an instance that has no tables the call errors (BackendUnavailable).
RB2 == /\ pcRB = "checked"
       /\ IF ReleaseFirst
          THEN IF dos["b2"] = "wiped" \/ file["b2"]
               THEN /\ pcRB' = "done" /\ UNCHANGED dos
               ELSE /\ pcRB' = "released" /\ dos' = [dos EXCEPT !["b2"] = "wiped"]
          ELSE /\ pcRB' = "released" /\ UNCHANGED dos
       /\ UNCHANGED <<t, brec, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

\* records.backends.remove: refused when a Mount references the record (FK) -> BackendInUse.
\* (Mutant ReleaseFirst = FALSE: the object is released only once the record is gone.)
RB3 == /\ pcRB = "released"
       /\ pcRB' = "done"
       /\ IF FkOn /\ (\E m \in Mounts : mOn[m] /\ mBk[m] = "b2")
          THEN UNCHANGED <<brec, cache, lastChangeT, dos>>
          ELSE /\ brec' = brec \ {"b2"} /\ Changed
               /\ dos' = IF ReleaseFirst \/ file["b2"] THEN dos ELSE [dos EXCEPT !["b2"] = "wiped"]
       /\ UNCHANGED <<t, file, mOn, mName, mBk, kOn, kName, kBound,
                       pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, staleBeyondTTL, fkErrors>>

(* ----- createMount(m3, name, backend) ----- *)
CM1 == /\ pcCM = "idle" /\ EnCM /\ Free
       /\ \E n \in Names, b \in Backends :
            /\ cmName' = n /\ cmBk' = b
            /\ IF ~CheckBackend \/ b \in brec THEN pcCM' = "checked" ELSE pcCM' = "done"   \* InvalidInput backendId
       /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

CM2 == /\ pcCM = "checked"
       /\ pcCM' = "done"
       /\ IF \E m \in Mounts : mOn[m] /\ mName[m] = cmName
          THEN UNCHANGED <<mOn, mName, mBk, cache, lastChangeT, fkErrors>>          \* NameTaken
          ELSE IF FkOn /\ cmBk \notin brec
          THEN /\ fkErrors' = fkErrors + 1                                          \* FK error -> 500
               /\ UNCHANGED <<mOn, mName, mBk, cache, lastChangeT>>
          ELSE /\ mOn' = [mOn EXCEPT !["m3"] = TRUE] /\ mName' = [mName EXCEPT !["m3"] = cmName]
               /\ mBk' = [mBk EXCEPT !["m3"] = cmBk] /\ Changed /\ UNCHANGED fkErrors
       /\ UNCHANGED <<t, brec, dos, file, kOn, kName, kBound, pcRB, cmName, cmBk, pcRM, rmM, pcRN, rnTo,
                       pcCK, ckName, ckSeen, pcRT, rtTo, rq, rqM, rqBk, rqName, rqAcked, rqStart,
                       staleBeyondTTL>>

(* ----- removeMount(m1 or m2) ----- *)
RM1 == /\ pcRM = "idle" /\ EnRM /\ Free
       /\ \E m \in {"m1", "m2"} :
            /\ rmM' = m
            /\ pcRM' = IF CheckKey /\ kOn /\ kName = mName[m] THEN "done" ELSE "checked"   \* MountInUse
       /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcCM, cmName, cmBk, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>
RM2 == /\ pcRM = "checked"
       /\ pcRM' = "done" /\ mOn' = [mOn EXCEPT ![rmM] = FALSE] /\ Changed
       /\ UNCHANGED <<t, brec, dos, file, mName, mBk, kOn, kName, kBound,
                       pcRB, pcCM, cmName, cmBk, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, staleBeyondTTL, fkErrors, rmM>>

(* ----- renameMount(m1, to) ----- *)
RN1 == /\ pcRN = "idle" /\ EnRN /\ Free
       /\ \E n \in Names :
            /\ rnTo' = n
            /\ pcRN' = IF CheckKey /\ kOn /\ kName = mName["m1"] THEN "done" ELSE "checked"
       /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>
RN2 == /\ pcRN = "checked"
       /\ pcRN' = "done"
       /\ IF mOn["m1"] /\ ~(UniqueOn /\ (\E m \in Mounts : mOn[m] /\ mName[m] = rnTo /\ m # "m1"))
          THEN mName' = [mName EXCEPT !["m1"] = rnTo] /\ Changed
          ELSE UNCHANGED <<mName, cache, lastChangeT>>      \* NotFound or NameTaken
       /\ UNCHANGED <<t, brec, dos, file, mOn, mBk, kOn, kName, kBound,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, staleBeyondTTL, fkErrors>>

(* ----- createKey(limited to name) ----- *)
CK1 == /\ pcCK = "idle" /\ EnCK /\ Free
       /\ \E n \in Names :
            /\ ckName' = n
            /\ IF \E m \in Mounts : mOn[m] /\ mName[m] = n
               THEN /\ pcCK' = "checked" /\ ckSeen' = CHOOSE m \in Mounts : mOn[m] /\ mName[m] = n
               ELSE /\ pcCK' = "done" /\ ckSeen' = None                                  \* InvalidInput
       /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>
CK2 == /\ pcCK = "checked"
       /\ pcCK' = "done" /\ kOn' = TRUE /\ kName' = ckName /\ kBound' = ckSeen
       /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, cache,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

(* ----- retargetMount(m1, backend): "Move to another backend", the last step of a move of files ----- *)
RT1 == /\ pcRT = "idle" /\ EnRT /\ Free
       /\ \E b \in Backends :
            /\ rtTo' = b /\ pcRT' = IF ~CheckBackend \/ b \in brec THEN "checked" ELSE "done"
       /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>
RT2 == /\ pcRT = "checked"
       /\ pcRT' = "done"
       /\ IF ~mOn["m1"] THEN UNCHANGED <<mBk, cache, lastChangeT, fkErrors>>      \* NotFound
          ELSE IF FkOn /\ rtTo \notin brec THEN fkErrors' = fkErrors + 1 /\ UNCHANGED <<mBk, cache, lastChangeT>>
          ELSE /\ mBk' = [mBk EXCEPT !["m1"] = rtTo] /\ Changed /\ UNCHANGED fkErrors
       /\ UNCHANGED <<t, brec, dos, file, mOn, mName, kOn, kName, kBound,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, staleBeyondTTL, rtTo>>

(* ----- a client's PUT through isolate i, name n ----- *)
\* The handler resolves the Mount from the isolate's snapshot and keeps that Storage Port.
PutStart(i) ==
  /\ EnPut /\ rq = "idle" /\ Usable(i)
  /\ \E m \in Mounts, n \in Names :
       /\ cache[i].snap[m].on /\ cache[i].snap[m].name = n
       /\ rq' = "started" /\ rqM' = m /\ rqBk' = cache[i].snap[m].bk /\ rqName' = n /\ rqStart' = t
       \* ghost: the snapshot disagrees with the records, and the last change is older than the TTL
       /\ staleBeyondTTL' = (staleBeyondTTL \/
            (t - lastChangeT >= TTL /\
             ~(\E m2 \in Mounts : mOn[m2] /\ mName[m2] = n /\ mBk[m2] = cache[i].snap[m].bk)))
  /\ UNCHANGED <<t, brec, dos, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rqAcked, lastChangeT, fkErrors>>

\* The body arrives, the Durable Object commits it.  An object with no tables fails the call.
PutLand ==
  /\ rq = "started" /\ rq' = "done"
  /\ IF dos[rqBk] = "wiped" THEN UNCHANGED <<file, dos, rqAcked>>
     ELSE /\ file' = [file EXCEPT ![rqBk] = TRUE] /\ UNCHANGED dos /\ rqAcked' = TRUE
  /\ UNCHANGED <<t, brec, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rqM, rqBk, rqName, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

\* The platform stops an idle object; it starts again with its tables.  A1: not before every
\* isolate's snapshot that mentions a Mount on it has expired, and no PUT is on its way.
Evict(b) ==
  /\ dos[b] = "wiped"
  /\ A1 => ( ~(rq = "started" /\ rqBk = b)
             /\ \A i \in Isolates : ~(Usable(i) /\ \E m \in Mounts : cache[i].snap[m].on /\ cache[i].snap[m].bk = b) )
  /\ dos' = [dos EXCEPT ![b] = "ready"]
  /\ UNCHANGED <<t, brec, file, mOn, mName, mBk, kOn, kName, kBound, cache,
                       pcRB, pcCM, cmName, cmBk, pcRM, rmM, pcRN, rnTo, pcCK, ckName, ckSeen, pcRT, rtTo,
                       rq, rqM, rqBk, rqName, rqAcked, rqStart, lastChangeT, staleBeyondTTL, fkErrors>>

Next == Tick \/ RB1 \/ RB2 \/ RB3 \/ CM1 \/ CM2 \/ RM1 \/ RM2 \/ RN1 \/ RN2 \/ CK1 \/ CK2
        \/ RT1 \/ RT2 \/ PutLand \/ (\E i \in Isolates : Fill(i) \/ PutStart(i)) \/ (\E b \in Backends : Evict(b))

Spec == Init /\ [][Next]_vars

(* ----- properties ----- *)

\* The records never leave a Mount pointing at a backend that has no record.
FkIntegrity == \A m \in Mounts : mOn[m] => mBk[m] \in brec

\* Two Mounts never share a name.
NameUnique == \A m1, m2 \in Mounts : (mOn[m1] /\ mOn[m2] /\ mName[m1] = mName[m2]) => m1 = m2

\* A key limited to a Mount's name reaches that Mount or none, never another Mount that took the name.
KeyBindsMount == kOn => \A m \in Mounts : (mOn[m] /\ mName[m] = kName) => m = kBound

\* A backend that has a Mount can be used: its object has not been wiped by a half-done removal.
LiveBackendUsable == \A m \in Mounts : mOn[m] => dos[mBk[m]] # "wiped"

\* A removed backend leaves no data behind in a Durable Object that nothing refers to.
NoOrphanData == \A b \in Backends : (b \notin brec) => ~file[b]

\* A request that starts after the TTL has passed since the last change resolves the current Mount.
StartHonoursConfig == ~staleBeyondTTL

\* A PUT that was acknowledged is in the backend its Mount points at now.
AckedWriteInPlace == rqAcked => (\E m \in Mounts : mOn[m] /\ mName[m] = rqName /\ mBk[m] = rqBk)
=============================================================================
