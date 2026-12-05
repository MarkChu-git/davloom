#!/bin/bash
# Runs every model and mutant and prints one line each:  name | expectation | TLC verdict | distinct states | depth | seconds
# usage: formal/webdav/run-all.sh [tla2tools.jar]     (needs Java; at most 2 TLC workers)
JAR=${1:-${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}}
cd "$(dirname "$0")"
run() { # dir cfg module expectation
  local start=$(date +%s)
  local out; out=$(cd "$1" && java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers 2 -metadir "${TMPDIR:-/tmp}/tlc-$$" -config "$2" "$3.tla" 2>&1)
  rm -rf "${TMPDIR:-/tmp}/tlc-$$"
  local verdict; verdict=$(grep -m1 -E "^Error: (Invariant|Action property|Temporal)|No error has been found|Error: Deadlock|Error: Assumption|Error: Evaluating" <<<"$out" | sed -e 's/^Error: //' -e 's/ is violated\.//' -e 's/Model checking completed. //')
  local states; states=$(grep -E "distinct states found" <<<"$out" | tail -1 | sed -E 's/.* ([0-9,]+) distinct states found.*/\1/')
  local depth; depth=$(grep -m1 "depth of the complete state graph" <<<"$out" | sed -E 's/.*search is ([0-9]+)\./\1/')
  printf '%-40s | %-9s | %-42s | %12s | %3s | %4ss\n' "$2" "$4" "$verdict" "$states" "$depth" "$(( $(date +%s) - start ))"
}
run . LockStore.cfg LockStore pass
for m in m1a_no_below_clause m1b_nonatomic_create m1c_refresh_no_expiry_guard m1d_covering_ignores_depth m1e_shared_vs_exclusive_allowed m1f_token_reuse; do run mutants $m.cfg $m violated; done
run . ObjectStoreMove.cfg ObjectStoreMove pass
run . ObjectStoreMove_edit.cfg ObjectStoreMove FINDING
run . ObjectStoreMove_delete.cfg ObjectStoreMove FINDING
for m in m3a_copy_lost m3b_journal_kept m3c_no_journal_guard; do run mutants $m.cfg $m violated; done
run mutants fix3_resume_skips_held.cfg fix3_resume_skips_held pass-fix
run mutants fix3_resume_skips_held_deletes.cfg fix3_resume_skips_held still-FINDING
run . RequestRaces.cfg RequestRaces pass
run . ok_no_orphan_after_delete.cfg RequestRaces pass
for c in race_write_lock race_lost_lock race_if_match race_if_none_match orphan_move_overwrite orphan_cleanup_failure info_refused_lock; do run . $c.cfg RequestRaces FINDING; done
for c in fix_lost_lock fix_if_none_match fix_orphan_move_overwrite; do run . $c.cfg RequestRaces pass-fix; done
for m in m2a_put_skips_parent_lock m2b_delete_skips_member_locks m2c_move_skips_destination m2d_check_ignores_locks m2e_lock_ignores_conflicts m2f_put_ignores_preconditions m2g_cleanup_noop m2h_put_without_parent_check m2i_lock_skips_conflict_check; do run mutants $m.cfg $m violated; done
