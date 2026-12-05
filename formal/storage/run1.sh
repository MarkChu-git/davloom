#!/bin/sh
# usage: run1.sh Spec.tla Spec.cfg   (runs from this directory)
TLA=${TLA:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}
cd "$(dirname "$0")" && java -XX:+UseParallelGC -cp "$TLA" tlc2.TLC -workers 2 -config "$2" "$1" 2>&1 | grep -v '^Picked'
