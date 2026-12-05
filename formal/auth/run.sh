#!/usr/bin/env bash
# Usage: formal/auth/run.sh <dir-with-spec> <Spec.tla> <config.cfg>   (run from anywhere)
# Prints the verdict, the counterexample (if any) and TLC's statistics. TLC state goes to a temp dir.
JAR="${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}"
cd "$1" || exit 2
meta="$(mktemp -d)"
start=$(date +%s)
java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers "${WORKERS:-2}" -metadir "$meta" -config "$3" "$2" 2>&1 \
  | grep -v "^Picked up\|^Parsing\|^Semantic\|^Progress\|^TLC2\|^Running\|^Starting\|^Computing\|^Finished comp\|^Estimates\|because two\|calculated\|^$\|average outdegree"
echo "seconds: $(( $(date +%s) - start ))"
rm -rf "$meta"
