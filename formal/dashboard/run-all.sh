#!/usr/bin/env bash
# Runs every baseline config and prints: config | verdict | states generated | distinct | depth | seconds.
# usage: formal/dashboard/run-all.sh   (needs java and tla2tools.jar; TLA2TOOLS=path overrides the jar)
cd "$(dirname "$0")" || exit 2
JAR="${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}"
for cfg in *.cfg; do
  name="${cfg%.cfg}"; mod="${name%%_*}"
  [ -f "$mod.tla" ] || continue
  start=$(date +%s)
  out=$(java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers 2 -metadir /tmp/claude-0/s/783978748665/scratchpad/tlc-states -config "$cfg" "$mod.tla" 2>&1)
  secs=$(( $(date +%s) - start ))
  if grep -q "No error has been found" <<<"$out"; then v="PASS"; else v=$(grep -m1 -E "^Error: (Invariant|Temporal|Action)" <<<"$out" | sed 's/^Error: //; s/ is violated.*/ VIOLATED/; s/Temporal properties were violated/Temporal property VIOLATED/'); fi
  [ -z "$v" ] && v="ERROR: $(grep -m1 '^Error' <<<"$out")"
  gen=$(grep -oE "[0-9,]+ states generated, [0-9,]+ distinct" <<<"$out" | tail -1 | tr -d ',')
  depth=$(grep -oE "depth of the complete state graph search is [0-9]+" <<<"$out" | grep -oE "[0-9]+$")
  [ -z "$depth" ] && depth=$(grep -oE "The depth of the complete state graph search is [0-9]+|depth [0-9]+" <<<"$out" | grep -oE "[0-9]+$" | tail -1)
  printf '%-34s %-42s %-40s depth=%-3s %ss\n' "$name" "$v" "${gen:-?}" "${depth:-?}" "$secs"
done
