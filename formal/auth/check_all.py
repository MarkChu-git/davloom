#!/usr/bin/env python3
"""Runs every model configuration of formal/auth and checks the verdict TLC gives.

  python3 formal/auth/check_all.py          # all
  python3 formal/auth/check_all.py KeyUse   # only specs whose name starts with the argument

PASS = no error. VIOLATION(x) = TLC reports property x violated: these are the findings the README
discusses, kept as their own configs so the counterexample can be replayed.
"""
import os, re, subprocess, sys, tempfile, time, shutil
HERE = os.path.dirname(os.path.abspath(__file__))
JAR = os.environ.get("TLA2TOOLS", "/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar")
RUNS = [  # (spec, cfg, expected)
 ("Registration", "Registration", "PASS"),
 ("Registration", "Registration_token", "PASS"),
 ("Registration", "Registration_token_noimp", "PASS"),
 ("Registration", "Registration_orphan_regonly", "PASS"),
 ("Registration", "Registration_crash", "OwnerCanSignIn"),
 ("Registration", "Registration_orphan", "NoAdoption"),
 ("KeyScope", "KeyScope", "NoForeignReach"),
 ("KeyScope", "KeyScope_atomic", "PASS"),
 ("KeyUse", "KeyUse", "PASS"),
 ("KeyUse", "KeyUse_fixed", "PASS"),
 ("KeyUse", "KeyUse_local", "LocalRevokeImmediate"),
 ("StepUp", "StepUp", "PASS"),
 ("StepUp", "StepUp_revoking", "PASS"),
 ("StepUp", "StepUp_fixexec", "PASS"),
 ("StepUp", "StepUp_exec", "FreshAtExecution"),
 ("StepUp", "StepUp_stale", "NoStaleSessionAfterPasswordChange"),
 ("Attempts", "Attempts", "PASS"),
 ("Attempts", "Attempts_nonatomic", "AtMostMaxPerWindow"),
 ("Audit", "Audit", "PASS"),
 ("Audit", "Audit_faults", "PASS"),
 ("Audit", "Audit_faults_complete", "CommittedIsAudited"),
]
only = sys.argv[1:]
bad = 0
print(f"{'config':32} {'expected':36} {'result':36} {'states':>10} {'distinct':>9} {'depth':>5} {'sec':>4}")
for spec, cfg, want in RUNS:
    if only and not any(spec.startswith(o) or cfg.startswith(o) for o in only): continue
    meta = tempfile.mkdtemp(); t = time.time()
    out = subprocess.run(["java", "-XX:+UseParallelGC", "-cp", JAR, "tlc2.TLC", "-workers", "2",
        "-metadir", meta, "-config", cfg + ".cfg", spec + ".tla"], cwd=HERE, capture_output=True, text=True).stdout
    shutil.rmtree(meta, ignore_errors=True)
    m = re.search(r"Error: (?:Invariant|Action property|Temporal property) (\S+) is violated", out)
    got = m.group(1) if m else ("PASS" if "No error has been found" in out else "ERROR")
    st = re.search(r"(\d+) states generated, (\d+) distinct states found", out)
    dp = re.search(r"depth of the complete state graph search is (\d+)", out) or re.search(r"depth is (\d+)", out)
    if got != "PASS" and got != "ERROR":  # counterexample length = number of "State N:" lines
        dp_txt = str(len(re.findall(r"^State \d+:", out, re.M))) + "*"
    else:
        dp_txt = dp.group(1) if dp else "?"
    ok = got == want; bad += not ok
    print(f"{cfg:32} {want:36} {('ok ' if ok else 'BAD ') + got:36} {st.group(1) if st else '?':>10} {st.group(2) if st else '?':>9} {dp_txt:>5} {int(time.time()-t):>4}")
print("(* = length of the counterexample trace, in states)")
sys.exit(1 if bad else 0)
