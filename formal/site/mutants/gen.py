#!/usr/bin/env python3
"""Generate the mutants: a copy of a spec with one guard weakened, plus the cfg that must now fail.

Each entry: (mutant name, base module, base cfg, [(old, new)...], expected failing property).
`python3 gen.py` rewrites the .tla/.cfg files here; `./check.sh` runs them and checks TLC reports
the expected violation.  Every `old` must occur exactly once in the base spec, or generation stops.
"""
import re, sys, pathlib

HERE = pathlib.Path(__file__).parent
BASE = HERE.parent

MUTANTS = []
def mutant(name, base, cfg, edits, expect):
    MUTANTS.append((name, base, cfg, edits, expect))

exec(open(HERE / "mutants.def.py").read())

manifest = []
for name, base, cfg, edits, expect in MUTANTS:
    src = (BASE / f"{base}.tla").read_text()
    for old, new in edits:
        n = src.count(old)
        if n != 1:
            sys.exit(f"{name}: expected exactly one occurrence of {old!r} in {base}.tla, found {n}")
        src = src.replace(old, new)
    src = re.sub(r"MODULE\s+" + base, "MODULE " + name, src, count=1)
    src = src.replace("-" * 20 + " MODULE " + name, "-" * 20 + " MODULE " + name)  # keep header shape
    (HERE / f"{name}.tla").write_text(src)
    (HERE / f"{name}.cfg").write_text((BASE / f"{cfg}.cfg").read_text())
    manifest.append(f"{name}\t{expect}")
(HERE / "MANIFEST.tsv").write_text("\n".join(manifest) + "\n")
print(f"{len(manifest)} mutants written")
