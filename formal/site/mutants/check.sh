#!/usr/bin/env bash
# Runs every mutant in MANIFEST.tsv and checks that TLC reports the expected violation.
cd "$(dirname "$0")"
JAR="${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}"
fail=0
while IFS=$'\t' read -r name expect; do
  [ -z "$name" ] && continue
  [ -n "${1:-}" ] && [ "$1" != "$name" ] && continue
  out=$(java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers 2 -metadir "${TMPDIR:-/tmp}/tlc-site-$$" -config "$name.cfg" "$name.tla" 2>&1)
  case "$expect" in pass) pat="Model checking completed. No error has been found" ;; temporal:*) pat="Temporal properties were violated" ;; action:*) pat="Action property ${expect#action:} is violated" ;; *) pat="Invariant $expect is violated" ;; esac
  if echo "$out" | grep -qE "$pat"; then
    echo "$( [ "$expect" = pass ] && echo HOLDS || echo KILLED)   $name  ($expect)  $(echo "$out" | grep -E '[0-9]+ states generated, ' | tail -1)"
  else
    echo "SURVIVED $name  (expected $expect)"; fail=1
  fi
done < MANIFEST.tsv
exit $fail
