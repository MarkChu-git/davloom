#!/usr/bin/env python3
"""Condenses TLC output: verdict, statistics, and the counterexample as one line per step
showing the action and only the variables that changed.  Usage: run.sh ... | condense.py"""
import re, sys
text = sys.stdin.read()
for line in text.splitlines():
    if line.startswith(("Error:", "Model checking completed", "Temporal property", "The depth", "Finished in")) \
       or re.match(r"\d+ states generated", line):
        if not line.startswith("Error: The behavior"):
            print(line)
states = re.split(r"\nState (\d+): ", text)
prev = {}
i = 1
while i < len(states):
    n, body = states[i], states[i + 1]
    head, _, rest = body.partition("\n")
    cur = {}
    for m in re.finditer(r"^/\\ (\w+) = (.*)$", rest, re.M):
        cur[m.group(1)] = m.group(2)
    if head.startswith(("Stuttering", "Back to state")):
        print(f"  {n}. {head}")
    else:
        act = re.sub(r"\s*line.*", "", head).strip("<>")
        diff = {k: v for k, v in cur.items() if prev.get(k) != v}
        print(f"  {n}. {act}: " + ", ".join(f"{k}={v}" for k, v in diff.items()))
    prev = cur
    i += 2
