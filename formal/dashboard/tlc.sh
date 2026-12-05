#!/usr/bin/env bash
# usage: formal/dashboard/tlc.sh <Module> <config-without-.cfg> [extra tlc args]
# Runs TLC on a spec in this directory (or mutants/ if the module name starts with a mutant name).
JAR="${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}"
cd "$(dirname "$0")" || exit 2
mod="$1"; cfg="$2"; shift 2
dir=.; [ -f "mutants/$mod.tla" ] && dir=mutants
cd "$dir" || exit 2
[ -f "$cfg.cfg" ] || cp "../$cfg.cfg" . 2>/dev/null
exec java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers 2 -metadir /tmp/claude-0/s/783978748665/scratchpad/tlc-states -config "$cfg.cfg" "$mod.tla" "$@"
