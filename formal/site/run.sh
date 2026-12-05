#!/usr/bin/env bash
# Usage: formal/site/run.sh Module Config [extra TLC args]   (run from anywhere)
# TLC 2.19 jar: set TLA2TOOLS, default is the scratch copy used for the first run.
set -u
cd "$(dirname "$0")"
JAR="${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}"
mod="$1"; cfg="$2"; shift 2
exec java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers 2 -metadir "${TMPDIR:-/tmp}/tlc-site-$$" -config "$cfg" "$mod" "$@"
