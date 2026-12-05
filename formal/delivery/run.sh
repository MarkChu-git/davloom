#!/usr/bin/env bash
# Usage: formal/delivery/run.sh <Module> <config-name-without-.cfg> [dir]
# Runs TLC (1 worker for deterministic shortest traces; at most 2 allowed) and prints the verdict and the counterexample.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
jar="${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}"
dir="${3:-$here}"
cd "$dir" && java -XX:+UseParallelGC -cp "$jar" tlc2.TLC -metadir "${TMPDIR:-/tmp}/tlc-delivery" -workers 1 -config "$2.cfg" "$1.tla" 2>&1 | grep -v "^Picked up"
