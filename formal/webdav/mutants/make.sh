#!/bin/bash
# make.sh <mutant> <base-module> <sed-expr> [cfg-sed-expr]
# Copies ../<base>.tla to <mutant>.tla with MODULE renamed and the sed edit applied, and ../<base>.cfg likewise.
set -e
cd "$(dirname "$0")"
m=$1; base=$2
sed -e "s/MODULE $base/MODULE $m/" -e "$3" "../$base.tla" > "$m.tla"
if [ -n "$4" ]; then sed -e "$4" "../$base.cfg" > "$m.cfg"; else cp "../$base.cfg" "$m.cfg"; fi
if [ -z "$4" ] && cmp -s "../$base.tla" <(sed "s/MODULE $m/MODULE $base/" "$m.tla"); then echo "MUTANT $m IS IDENTICAL TO BASE" >&2; exit 1; fi
