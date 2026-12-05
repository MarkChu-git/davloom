#!/usr/bin/env python3
"""Writes the mutants of the models in ../ : a copy of a spec (module renamed) with ONE guard
weakened or removed, and a cfg.  `run-mutants.sh` then shows that TLC reports the named
invariant as violated, so the invariant is not vacuous.

Each entry: name, base spec, base cfg, [(old, new)] edits of the spec, [(old, new)] edits of the cfg,
invariants to check, expected violated invariant."""
import re, os, sys
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)

MUTANTS = [
 # --- MoveJournal ---------------------------------------------------------------------------
 ("MJ_noresume", "MoveJournal", "MoveJournal.fixed.cfg", [], [("Resume = TRUE", "Resume = FALSE")],
  "NoLoss", "NoLoss", "the resumeMove branch is removed: a retry replaces the destination that holds the only copy"),
 ("MJ_remove_before_copy", "MoveJournal", "MoveJournal.fixed.cfg",
  [('/\\ pc = "copy" /\\ todo = {}\n  /\\ pc\' = "removing"', '/\\ pc = "copy"\n  /\\ pc\' = "removing"')], [],
  "NoLoss", "NoLoss", "the source's keys are removed before every copy is done"),
 ("MJ_copy_nothing", "MoveJournal", "MoveJournal.fixed.cfg",
  [("/\\ \\E n \\in todo : /\\ dstOrig' = dstOrig \\cup {n} /\\ todo' = todo \\ {n}", "/\\ \\E n \\in todo : /\\ dstOrig' = dstOrig /\\ todo' = todo \\ {n}")], [],
  "Converged", "Converged", "a copy that copies nothing"),
 ("MJ_fix_half", "MoveJournal", "MoveJournal.fixed.cfg",
  [('/\\ journal\' = IF Fix THEN "none" ELSE journal\n  /\\ UNCHANGED <<srcOn, src, dstGen, jgen', '/\\ journal\' = journal\n  /\\ UNCHANGED <<srcOn, src, dstGen, jgen')], [],
  "NoStaleResume", "NoStaleResume", "the proposed fix applied to MKCOL but not to DELETE of the destination"),
 # --- DoWrite -------------------------------------------------------------------------------
 ("DW_nosweep", "DoWrite", "DoWrite.cfg", [], [("Sweep = TRUE", "Sweep = FALSE")], "NoLeak", "NoLeak", "the constructor does not sweep pending chunks"),
 ("DW_splitcommit_noguard", "DoWrite", "DoWrite.cfg", [], [("SplitCommit = FALSE", "SplitCommit = TRUE"), ("SweepGuard = TRUE", "SweepGuard = FALSE")],
  "EntryHasChunks", "EntryHasChunks", "the pending row is deleted after the commit AND the sweep lacks NOT IN entries"),
 ("DW_reuse_ids", "DoWrite", "DoWrite.cfg", [], [("FreshIds = TRUE", "FreshIds = FALSE")], "ReadIsWhole", "ReadIsWhole", "content ids are reused"),
 ("DW_keep_old_chunks", "DoWrite", "DoWrite.cfg", [("/\\ chunks' = {k \\in chunks : k[1] # entry}\n  /\\ entry' = wcontent[w]", "/\\ chunks' = chunks\n  /\\ entry' = wcontent[w]")], [], "NoLeak", "NoLeak", "the commit does not drop the replaced content's chunks"),
 ("DW_discard_keeps_chunks", "DoWrite", "DoWrite.cfg", [("/\\ chunks' = {k \\in chunks : k[1] # wcontent[w]}\n  /\\ pending' = pending \\ {wcontent[w]}", "/\\ chunks' = chunks\n  /\\ pending' = pending \\ {wcontent[w]}")], [], "NoLeak", "NoLeak", "discard() leaves the chunks"),
 ("DW_early_commit", "DoWrite", "DoWrite.cfg", [('/\\ wphase[w] = "full"\n  /\\ chunks\' = {k', '/\\ wphase[w] \\in {"chunk1", "full"}\n  /\\ chunks\' = {k')], [], "EntryHasChunks", "EntryHasChunks", "the commit runs before every chunk is stored"),
 ("DW_short_read_ok", "DoWrite", "DoWrite.cfg", [("/\\ rfailed' = TRUE /\\ rphase' = \"done\" /\\ UNCHANGED <<rstamps, rpos>>", "/\\ rfailed' = FALSE /\\ rphase' = \"done\" /\\ UNCHANGED <<rstamps, rpos>>")], [], "ReadIsWhole", "ReadIsWhole", "a reader whose chunk is gone ends without an error"),
 # --- UsageCache ----------------------------------------------------------------------------
 ("UC_noversion", "UsageCache", "UsageCache.cfg", [], [("UseVersion = TRUE", "UseVersion = FALSE"), ("MaxT = 6", "MaxT = 5")], "CacheStaleBound", "CacheStaleBound", "the short lifetime after a change is not used"),
 ("UC_version_at_end", "UsageCache", "UsageCache.cfg", [("measured' = [NOREC EXCEPT !.ok = TRUE, !.at = pending.at, !.ver = pending.ver,", "measured' = [NOREC EXCEPT !.ok = TRUE, !.at = pending.at, !.ver = version,")], [("MaxT = 6", "MaxT = 5")], "CacheStaleBound", "CacheStaleBound", "the version is read when the listing ends, not before it starts"),
 ("UC_ahead", "UsageCache", "UsageCache.cfg", [("pending' = [pending EXCEPT !.val = truth]", "pending' = [pending EXCEPT !.val = truth + 1]")], [("MaxT = 6", "MaxT = 5")], "NeverAhead", "NeverAhead", "a listing that counts a file that is not there"),
 # --- UpgradePipeline -----------------------------------------------------------------------
 ("UP_breaking", "UpgradePipeline", "UpgradePipeline.cfg", [], [("Breaking = {}", "Breaking = {2}")], "ServingCompatible", "ServingCompatible", "a migration that the previous Worker cannot work with"),
 ("UP_undocumented", "UpgradePipeline", "UpgradePipeline.cfg", [], [("Documented = TRUE", "Documented = FALSE")], "ServingCompatible", "ServingCompatible", "a D1 restore with the new Worker still deployed"),
 ("UP_nonatomic", "UpgradePipeline", "UpgradePipeline.cfg", [], [("AtomicMigration = TRUE", "AtomicMigration = FALSE")], "NoHalfMigration", "NoHalfMigration", "a migration that applies half"),
 ("UP_deploy_first", "UpgradePipeline", "UpgradePipeline.cfg", [('MigrateDone == /\\ pc = "migrating" /\\ ~partial /\\ s = N', 'MigrateDone == /\\ pc = "migrating"')], [], "ServingCompatible", "ServingCompatible", "the Worker is deployed without waiting for every migration"),
 # --- ConfigLife ----------------------------------------------------------------------------
 ("CL_nocheckkey", "ConfigLife", "ConfigLife.keys.atomic.cfg", [], [("CheckKey = TRUE", "CheckKey = FALSE")], "KeyBindsMount", "KeyBindsMount", "ensureNoKeyLimitedTo removed, even with ops serialised"),
 ("CL_nounique", "ConfigLife", "ConfigLife.keys.atomic.cfg", [], [("UniqueOn = TRUE", "UniqueOn = FALSE")], "NameUnique", "NameUnique", "the UNIQUE index on mounts.name removed"),
 ("CL_nofk", "ConfigLife", "ConfigLife.backends.atomic.cfg", [], [("FkOn = TRUE", "FkOn = FALSE"), ("CheckBackend = TRUE", "CheckBackend = FALSE")], "FkIntegrity", "FkIntegrity", "no foreign key and no check that the backend exists"),
 ("CL_nomountcheck", "ConfigLife", "ConfigLife.backends.atomic.cfg",
  [('IF "b2" \\in brec /\\ ~(\\E m \\in Mounts : mOn[m] /\\ mBk[m] = "b2")', 'IF "b2" \\in brec')], [], "LiveBackendUsable", "LiveBackendUsable", "removeBackend does not look for Mounts that use the backend"),
 ("CL_nottl", "ConfigLife", "ConfigLife.traffic.cfg", [], [("TtlOn = TRUE", "TtlOn = FALSE")], "StartHonoursConfig", "StartHonoursConfig", "a namespace snapshot never expires"),
 ("CL_noA1", "ConfigLife", "ConfigLife.noA1.cfg", [], [], "NoOrphanData", "NoOrphanData", "assumption A1 dropped: a wiped object may restart while a stale snapshot still names it"),
]

for name, base, cfg, sedits, cedits, invs, expect, why in MUTANTS:
    spec = open(os.path.join(root, base + ".tla")).read()
    spec = spec.replace("MODULE " + base, "MODULE " + name, 1)
    spec = re.sub(r"^-+ MODULE", "---- MODULE", spec, count=1, flags=re.M)
    spec = spec.replace("(* %s *)" % base, "")
    for old, new in sedits:
        if old not in spec:
            sys.exit("%s: spec text not found: %r" % (name, old))
        spec = spec.replace(old, new, 1)
    spec = "\\* MUTANT %s: %s\n\\* base: ../%s.tla; expected: TLC reports %s violated\n" % (name, why, base, expect) + spec
    c = open(os.path.join(root, cfg)).read()
    for old, new in cedits:
        if old not in c:
            sys.exit("%s: cfg text not found: %r" % (name, old))
        c = c.replace(old, new, 1)
    c = re.sub(r"^INVARIANTS.*$", "INVARIANTS " + invs, c, flags=re.M)
    open(os.path.join(here, name + ".tla"), "w").write(spec.replace("\\* MUTANT", "\\* MUTANT"))
    open(os.path.join(here, name + ".cfg"), "w").write(c)
    open(os.path.join(here, name + ".expect"), "w").write(expect + "\n")
print("wrote", len(MUTANTS), "mutants")
