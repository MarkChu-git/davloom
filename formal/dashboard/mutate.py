#!/usr/bin/env python3
"""Mutation check for the Dashboard models.

Each mutant is a copy of a spec with ONE guard weakened or removed (exact text replaced).
It is written to mutants/<Spec>_<Name>.tla (+ .cfg copied from the baseline config) and run
with TLC. A mutant must make TLC report a violation; "SURVIVED" means the property it was
meant to protect is vacuous for that guard.

usage: ./mutate.py [SpecName ...]     (default: all)
"""
import os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
JAR = os.environ.get("TLA2TOOLS", "/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar")
META = "/tmp/claude-0/s/783978748665/scratchpad/tlc-states"

# (spec, mutant name, baseline cfg that PASSES, old text, new text, what it removes)
MUTANTS = []
exec(open(os.path.join(HERE, "mutants.def.py")).read())

def run(spec, name, cfg, old, new, why):
    src = open(os.path.join(HERE, spec + ".tla")).read()
    olds, news = (old, new) if isinstance(old, list) else ([old], [new])
    out = src
    for o, n in zip(olds, news):
        if out.count(o) != 1:
            return ("BAD-MUTANT (pattern occurs %d times)" % out.count(o), "")
        out = out.replace(o, n)
    mod = f"{spec}_{name}"
    out = out.replace(f"MODULE {spec} ", f"MODULE {mod} ", 1)
    out = re.sub(r"-+ MODULE", "---- MODULE", out, count=1) if False else out
    os.makedirs(os.path.join(HERE, "mutants"), exist_ok=True)
    open(os.path.join(HERE, "mutants", mod + ".tla"), "w").write(out)
    cfgtxt = open(os.path.join(HERE, cfg + ".cfg")).read()
    open(os.path.join(HERE, "mutants", mod + ".cfg"), "w").write(cfgtxt)
    p = subprocess.run(["java", "-XX:+UseParallelGC", "-cp", JAR, "tlc2.TLC", "-workers", "2",
                        "-metadir", META, "-config", mod + ".cfg", mod + ".tla"],
                       cwd=os.path.join(HERE, "mutants"), capture_output=True, text=True, timeout=900)
    txt = p.stdout + p.stderr
    m = re.search(r"Error: (Invariant \S+ is violated|Temporal properties were violated|Action property \S+ is violated)", txt)
    stats = re.search(r"(\d+) states generated, (\d+) distinct states found", txt)
    st = f"{stats.group(1)} gen / {stats.group(2)} distinct" if stats else ""
    if "Model checking completed. No error has been found" in txt:
        return ("SURVIVED (no violation)", st)
    if m:
        return ("KILLED: " + m.group(1), st)
    return ("ERROR in TLC run: " + txt[-300:].replace("\n", " "), st)

if __name__ == "__main__":
    only = set(sys.argv[1:])
    for spec, name, cfg, old, new, why in MUTANTS:
        if only and spec not in only:
            continue
        verdict, st = run(spec, name, cfg, old, new, why)
        print(f"{spec}_{name:<22} {verdict:<48} [{st}]  -- {why}")
