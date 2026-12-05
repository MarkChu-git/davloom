#!/usr/bin/env python3
"""Writes the mutant specs in this directory from the base specs in ../.
Each mutant removes or weakens exactly one guard; the script fails when the text it replaces is
no longer in the base spec, so a mutant can never silently stop mutating.
Usage: python3 -I mutants/generate.py   (from formal/delivery)"""
import os, sys
here = os.path.dirname(os.path.abspath(__file__))
base = os.path.dirname(here)

def mutate(src, dst, module, edits, note):
    text = open(os.path.join(base, src)).read()
    for old, new in edits:
        if text.count(old) != 1:
            sys.exit(f"{dst}: expected exactly one occurrence of: {old!r} (found {text.count(old)})")
        text = text.replace(old, new)
    text = text.replace(f"MODULE {src[:-4]} ", f"MODULE {module} ")
    text = text.replace("EXTENDS", f"(* MUTANT: {note} *)\nEXTENDS", 1)
    open(os.path.join(here, dst), "w").write(text)

# ---- Deploy ----
mutate("Deploy.tla", "Deploy_M_swap.tla", "Deploy_M_swap", [
    ('/\\ run.ph = "built"\n  /\\ \\/ /\\ schema\' = Max(schema, Need(run.c))\n        /\\ run\' = [run EXCEPT !.ph = "migrated"]',
     '/\\ run.ph = "deployed"\n  /\\ \\/ /\\ schema\' = Max(schema, Need(run.c))\n        /\\ run\' = [run EXCEPT !.ph = "migrated"]'),
    ('/\\ run.ph = "migrated"\n  /\\ live\' = run.c', '/\\ run.ph = "built"\n  /\\ live\' = run.c'),
    ('/\\ run.ph = "deployed"\n  /\\ \\E r \\in {"success", "failure"}', '/\\ run.ph = "migrated"\n  /\\ \\E r \\in {"success", "failure"}'),
], "deploy.yml runs `wrangler deploy` BEFORE `d1 migrations apply`.")

mutate("Deploy.tla", "Deploy_M_continue.tla", "Deploy_M_continue", [
    ('        /\\ Finish("failure", TRUE)\n        /\\ UNCHANGED <<live, hist>>',
     '        /\\ run\' = [run EXCEPT !.ph = "migrated"]\n        /\\ UNCHANGED <<pushed, pending, live, hist, tainted, lastRes, midCancel>>'),
], "a failed `d1 migrations apply` does not stop the job (continue-on-error).")

mutate("Deploy.tla", "Deploy_M_cancel.tla", "Deploy_M_cancel", [
    ("       THEN (run' = [c |-> c, ph |-> \"queued\"] /\\ pending' = 0)\n       ELSE (pending' = c /\\ run' = run)\n  /\\ midCancel' = midCancel",
     "       THEN (run' = [c |-> c, ph |-> \"queued\"] /\\ pending' = 0)\n       ELSE (pending' = 0 /\\ run' = [c |-> c, ph |-> \"queued\"])\n  /\\ midCancel' = (midCancel \\/ run.ph \\in {\"migrated\"})"),
], "concurrency `cancel-in-progress: true` (deploy.yml:16 flipped): a push cancels the running deploy.")

mutate("Deploy.tla", "Deploy_M_dropnewest.tla", "Deploy_M_dropnewest", [
    ("ELSE (pending' = c /\\ run' = run)", "ELSE (pending' = (IF pending = 0 THEN c ELSE pending) /\\ run' = run)"),
], "the pending slot keeps the OLDER pending run and drops the newest push.")

# ---- Release ----
mutate("Release.tla", "Release_M_noscan.tla", "Release_M_noscan", [
    ("  /\\ IF run[v].c \\in Vulnerable\n       THEN Finish(v)\n       ELSE (run' = [run EXCEPT ![v].ph = \"scanned\"] /\\ pend' = pend)",
     "  /\\ run' = [run EXCEPT ![v].ph = \"scanned\"] /\\ pend' = pend"),
], "publish no longer depends on the scan (`needs: [image, scan]` dropped, or Trivy exit code ignored).")

mutate("Release.tla", "Release_M_prelatest.tla", "Release_M_prelatest", [
    ("/\\ latest' = IF v \\in Pre THEN latest ELSE v", "/\\ latest' = v"),
], "the `[[ \"$VERSION\" != *-* ]]` guard on the `latest` tag (release.yml:174) is removed.")

# ---- StackMerge ----
mutate("StackMerge.tla", "StackMerge_M_nobase.tla", "StackMerge_M_nobase", [
    ('  /\\ base[n] = "main"                       \\* GUARD G1: step 1\n', ''),
], "CLAUDE.md step 1 dropped: the agent merges a PR without checking that its base is main.")
mutate("StackMerge.tla", "StackMerge_M_noreview.tla", "StackMerge_M_noreview", [
    ('  /\\ reviewed[n] = diff[n]                  \\* GUARD G3: reviewer found no defect\n', ''),
], "the reviewer guard dropped: product code merges without a review of its diff.")
mutate("StackMerge.tla", "StackMerge_M_nocheck.tla", "StackMerge_M_nocheck", [
    ('  /\\ checked[n] = head[n]                   \\* GUARD G2: step 2\n', ''),
], "CLAUDE.md step 2 dropped: the agent does not wait for the checks of the head it merges.")
