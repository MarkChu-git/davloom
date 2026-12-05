#!/usr/bin/env bash
# Runs every model and prints: module, cfg, expectation, TLC verdict, states generated/distinct, depth, seconds.
# FAST=1 skips the three slowest HeroLight runs. Needs java and TLA2TOOLS (TLC 2.19).
cd "$(dirname "$0")"
JAR="${TLA2TOOLS:-/tmp/claude-0/s/783978748665/scratchpad/tla/tla2tools.jar}"
# module cfg expect   (expect = pass | the violated property; "finding" rows are real or accepted findings)
RUNS='
Language Language pass
Language Language_settles pass
Language Language_plainclick pass
Language Language_anchor_fixed pass
Language Language_anchor AnchorMatchesPage
Language Language_newtab IntentHonoured
Language Language_nostorage IntentHonoured
Language Language_doomed NoDoomedHydration
Appearance Appearance pass
Appearance Appearance_nostorage pass
Appearance Appearance_crosstab_fixed pass
Appearance Appearance_glyph_fixed pass
Appearance Appearance_crosstab StoreMatchesDisplay
Appearance Appearance_crosstab_deadclick NoDeadClick
Appearance Appearance_glyph NoWrongGlyph
SearchPalette SearchPalette pass
SearchPalette SearchPalette_deadshortcut NoDeadShortcut
NavMenu NavMenu pass
NavMenu NavMenu_fixed pass
NavMenu NavMenu_back OpenOnlyWhereOpened
NavMenu NavMenu_moving MovingCloses
NavMenu NavMenu_samepage LinkToSamePageCloses
Build Build pass
Build Build_deploy NothingPartialShipped
HeroLight HeroLight_flicker NoBlankFrame
HeroLight HeroLight_anyblank NoBlankFrameAny
HeroLight HeroLight pass slow
HeroLight HeroLight_fixed pass slow
HeroLight HeroLight_live pass slow
'
printf '%-14s %-30s %-10s %-34s %s\n' module cfg expected verdict "generated/distinct, depth, time"
echo "$RUNS" | while read -r mod cfg expect slow; do
  [ -z "$mod" ] && continue
  [ -n "${FAST:-}" ] && [ -n "$slow" ] && continue
  start=$(date +%s)
  out=$(java -XX:+UseParallelGC -cp "$JAR" tlc2.TLC -workers 2 -metadir "${TMPDIR:-/tmp}/tlc-site-$$" -config "$cfg.cfg" "$mod.tla" 2>&1)
  secs=$(( $(date +%s) - start ))
  if echo "$out" | grep -q "No error has been found"; then verdict=PASS
  else verdict=$(echo "$out" | grep -E "^Error: (Invariant|Action property|Temporal)" | head -1 | sed 's/Error: //; s/ is violated\.//; s/Temporal properties were violated\./temporal violated/'); fi
  stats=$(echo "$out" | grep -E '[0-9]+ states generated, ' | tail -1 | sed -E 's/([0-9,]+) states generated, ([0-9,]+) distinct.*/\1\/\2/')
  depth=$(echo "$out" | grep -E 'depth of the complete state graph search is' | sed -E 's/.* is ([0-9]+)\./\1/')
  [ -z "$depth" ] && depth="-"
  printf '%-14s %-30s %-10s %-34s %s, depth %s, %ss\n' "$mod" "$cfg" "$expect" "$verdict" "$stats" "$depth" "$secs"
done
