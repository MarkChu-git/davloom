#!/bin/sh
# usage: trace.sh Spec.tla Spec.cfg  -- prints the verdict and the action names of the counterexample
cd "$(dirname "$0")"; ./run1.sh "$1" "$2" | grep "^Error: Inv\|^Error: Temp\|^State [0-9]*: <\|No error\|states generated\|distinct states\|depth of\|Finished in" | sed 's/ line [0-9]*, col [0-9]* to line [0-9]*, col [0-9]* of module [A-Za-z]*//'
