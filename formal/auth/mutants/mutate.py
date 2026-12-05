#!/usr/bin/env python3
"""Mutation checks for the TLA+ models in formal/auth.

Each mutant copies a spec, applies exact-text edits (each `old` must occur exactly once, so the
mutant breaks loudly when the spec drifts), runs TLC with the given config and checks that TLC
reports the expected violation. A mutant that TLC passes means the property is vacuous.

  python3 formal/auth/mutants/mutate.py            # all mutants
  python3 formal/auth/mutants/mutate.py Registration_NoTrigger
"""
import os, re, subprocess, sys, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
AUTH = os.path.dirname(HERE)
JAR = os.environ.get("TLA2TOOLS", "/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar")

# name: (spec module, cfg to copy, [(old, new)], expected violated name)
MUTANTS = {}
exec(open(os.path.join(HERE, "mutants.table.py")).read())

def run(name):
    spec, cfg, edits, expected = MUTANTS[name]
    src = open(os.path.join(AUTH, spec + ".tla")).read()
    for old, new in edits:
        n = src.count(old)
        assert n == 1, f"{name}: edit text occurs {n} times: {old!r}"
        src = src.replace(old, new)
    src = src.replace(f"MODULE {spec} ", f"MODULE {name} ", 1)
    open(os.path.join(HERE, name + ".tla"), "w").write(src)
    # Isolate the property under test: the mutant's config checks only `expected`.
    lines = open(os.path.join(AUTH, cfg)).read().splitlines()
    invs = [l for l in lines if l.startswith("INVARIANTS")]
    inv_names = invs[0].split()[1:] if invs else []
    keep = [l for l in lines if not l.startswith(("INVARIANTS", "PROPERT"))]
    keep.append(("INVARIANTS " if expected in inv_names else "PROPERTY ") + expected)
    open(os.path.join(HERE, name + ".cfg"), "w").write("\n".join(keep) + "\n")
    meta = subprocess.run(["mktemp", "-d"], capture_output=True, text=True).stdout.strip()
    out = subprocess.run(
        ["java", "-XX:+UseParallelGC", "-cp", JAR, "tlc2.TLC", "-workers", "2", "-metadir", meta,
         "-config", name + ".cfg", name + ".tla"],
        cwd=HERE, capture_output=True, text=True).stdout
    shutil.rmtree(meta, ignore_errors=True)
    m = re.search(r"Error: (Invariant|Temporal property|Action property) (\S+) is violated", out)
    got = m.group(2) if m else None
    ok = got == expected
    states = re.search(r"(\d+) states generated, (\d+) distinct", out)
    print(f"{'KILLED ' if ok else 'SURVIVED/WRONG'} {name}: expected {expected}, TLC says {got or 'no violation'}"
          f" ({states.group(0) if states else '?'})")
    return ok

names = sys.argv[1:] or list(MUTANTS)
sys.exit(0 if all([run(n) for n in names]) else 1)
