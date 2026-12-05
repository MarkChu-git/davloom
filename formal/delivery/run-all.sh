#!/usr/bin/env bash
# Runs every model configuration and every mutant; prints one line per run:
#   <module> <config> <verdict> <states generated> <distinct> <depth> <seconds>
# Expected verdicts are in README.md. Usage: formal/delivery/run-all.sh
set -u
here="$(cd "$(dirname "$0")" && pwd)"
jar="${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}"
run() { # dir module cfg
  local start end out
  start=$(date +%s)
  out=$(cd "$1" && java -XX:+UseParallelGC -cp "$jar" tlc2.TLC -metadir "${TMPDIR:-/tmp}/tlc-delivery" -workers 2 -config "$3.cfg" "$2.tla" 2>&1)
  end=$(date +%s)
  local verdict states distinct depth
  verdict=$(grep -m1 -E "^Error: (Invariant|Action property|Temporal|Deadlock)|Model checking completed" <<<"$out" | sed -E 's/^Error: //; s/ is violated.*/ VIOLATED/; s/Model checking completed.*/PASS/')
  states=$(grep -oE "^[0-9]+ states generated" <<<"$out" | cut -d' ' -f1)
  distinct=$(grep -oE "[0-9]+ distinct states found" <<<"$out" | cut -d' ' -f1)
  depth=$(grep -oE "depth of the complete state graph search is [0-9]+" <<<"$out" | grep -oE "[0-9]+$")
  printf "%-22s %-28s %-42s %10s %9s %5s %4ss\n" "$2" "$3" "$verdict" "$states" "$distinct" "$depth" "$((end - start))"
}
for c in Deploy Deploy_breaking Deploy_rerun Deploy_manual Deploy_green Deploy_red; do run "$here" Deploy $c; done
for c in Release Release_offmain Release_latest Release_partial Release_retag; do run "$here" Release $c; done
for c in MainCI MainCI_cancelled MainCI_gate; do run "$here" MainCI $c; done
for c in PutPrecondition PutPrecondition_atomic; do run "$here" PutPrecondition $c; done
for c in StackMerge_noshaexec StackMerge_noshaexec_server StackMerge_fresh; do run "$here" StackMerge $c; done
for m in Deploy_M_swap Deploy_M_continue Deploy_M_cancel Deploy_M_dropnewest Release_M_noscan Release_M_prelatest \
         StackMerge_M_nobase StackMerge_M_nobase_reviewed StackMerge_M_noreview StackMerge_M_nocheck; do run "$here/mutants" "$m" "$m"; done
if [ "${SLOW:-0}" = 1 ]; then run "$here" StackMerge StackMerge; fi   # about 2.5 minutes
