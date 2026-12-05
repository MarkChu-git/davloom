#!/bin/sh
# Runs every mutant; each must make TLC report its expected invariant as violated.
TLA=${TLA:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}
cd "$(dirname "$0")" && python3 make-mutants.py >/dev/null || exit 1
fail=0
for t in ${@:-*.tla}; do
  m=${t%.tla}; want=$(cat $m.expect)
  out=$(java -XX:+UseParallelGC -cp "$TLA" tlc2.TLC -workers 2 -config $m.cfg $m.tla 2>&1)
  if echo "$out" | grep -q "^Error: Invariant $want is violated"; then
    st=$(echo "$out" | grep "^[0-9]* states generated" | sed 's/.*generated, //;s/ distinct.*//')
    printf "KILLED   %-26s %s violated (%s distinct states)\n" $m $want "$st"
  else
    printf "SURVIVED %-26s expected %s; got: %s\n" $m $want "$(echo "$out" | grep -m1 'Error\|No error')"; fail=1
  fi
done
exit $fail
