#!/bin/sh
# Runs every model of this directory and compares the verdict with the one recorded in README.md.
# At most 2 TLC workers.  Total: about 1 minute.  Mutants: mutants/run-mutants.sh (about 1 minute).
TLA=${TLA:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}
cd "$(dirname "$0")"
bad=0
while read spec cfg want; do
  [ -z "$spec" ] && continue
  start=$(date +%s)
  out=$(java -XX:+UseParallelGC -cp "$TLA" tlc2.TLC -workers 2 -config $cfg $spec.tla 2>&1)
  secs=$(( $(date +%s) - start ))
  if echo "$out" | grep -q "No error has been found"; then got=OK
  else got="VIOLATED:$(echo "$out" | grep -m1 '^Error: Invariant' | sed 's/Error: Invariant \([A-Za-z0-9]*\) .*/\1/')"; fi
  st=$(echo "$out" | grep "^[0-9]* states generated" | sed 's/ states generated, \([0-9]*\) distinct.*/ \1/')
  depth=$(echo "$out" | grep "depth of the complete" | sed 's/.*search is //;s/\.//')
  flag=ok; [ "$got" = "$want" ] || { flag=MISMATCH; bad=1; }
  printf "%-8s %-17s %-34s %-34s gen/distinct=%-16s depth=%-3s %ss\n" $flag $spec $cfg "$got" "$st" "$depth" $secs
done <<LIST
MoveJournal       MoveJournal.cfg                  OK
MoveJournal       MoveJournal.stale.cfg            VIOLATED:NoStaleResume
MoveJournal       MoveJournal.merge.cfg            VIOLATED:ReplaceMeansReplace
MoveJournal       MoveJournal.fixed.cfg            OK
DoWrite           DoWrite.cfg                      OK
DoWrite           DoWrite.noguard.cfg              OK
DoWrite           DoWrite.split.cfg                OK
UsageCache        UsageCache.cfg                   OK
UsageCache        UsageCache.joined.cfg            VIOLATED:SeesOldChanges
ConfigLife        ConfigLife.keys.cfg              VIOLATED:KeyBindsMount
ConfigLife        ConfigLife.keys.atomic.cfg       OK
ConfigLife        ConfigLife.backends.cfg          VIOLATED:LiveBackendUsable
ConfigLife        ConfigLife.backends.atomic.cfg   OK
ConfigLife        ConfigLife.releaselast.cfg       OK
ConfigLife        ConfigLife.traffic.cfg           OK
ConfigLife        ConfigLife.noA1.cfg              VIOLATED:NoOrphanData
ConfigLife        ConfigLife.acked.cfg             VIOLATED:AckedWriteInPlace
UpgradePipeline   UpgradePipeline.cfg              OK
UpgradePipeline   UpgradePipeline.breaking.cfg     VIOLATED:ServingCompatible
UpgradePipeline   UpgradePipeline.nonatomic.cfg    VIOLATED:NoHalfMigration
UpgradePipeline   UpgradePipeline.undocumented.cfg VIOLATED:ServingCompatible
LIST
exit $bad
