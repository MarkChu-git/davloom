# --- Language -------------------------------------------------------------------------------
# M1: the script redirects even when the page is already in the wanted language -> loop.
mutant("Lang_M1_loop", "Language", "Language",
       [("IF d /= \"none\" /\\ d /= url", "IF d /= \"none\"")], "HopsBounded")
# M2: the browser's language beats the stored choice.
mutant("Lang_M2_browserFirst", "Language", "Language",
       [("IF s = \"zh\" \\/ (s /= \"en\" /\\ b) THEN \"zh\"", "IF b \\/ s = \"zh\" THEN \"zh\"")], "StoredWins")
# M3: a reader with no choice and a non-Chinese browser is sent to English.
mutant("Lang_M3_defaultEn", "Language", "Language",
       [("ELSE IF s = \"en\" THEN \"en\"\n  ELSE \"none\"", "ELSE \"en\"")], "NeverTurnedAway")
# M4: the switcher forgets to remember the choice (rememberLanguage removed).
mutant("Lang_M4_noRemember", "Language", "Language_plainclick",
       [("stored' = IF StorageOn THEN l ELSE stored", "stored' = stored")], "IntentHonoured")
# M5: the switcher stops mapping the fragment.
mutant("Lang_M5_switchKeepsHash", "Language", "Language_anchor_fixed",
       [("hash' = IF hash = \"none\" THEN \"none\" ELSE l      \\* anchorAcross maps the heading id",
         "hash' = hash")], "AnchorMatchesPage")

# --- Appearance -----------------------------------------------------------------------------
# A1: the MutationObserver is never installed: hydration's data-theme removal shows.
mutant("App_M1_noObserver", "Appearance", "Appearance",
       [("  /\\ obsOn' = TRUE\n  /\\ pending' = FALSE        \\* a() ran before observe(): no records",
         "  /\\ obsOn' = FALSE\n  /\\ pending' = FALSE")], "NoFlash")
# A2: the observer callback writes without comparing (removes the `!==` guards): it feeds itself.
mutant("App_M2_unguardedObserver", "Appearance", "Appearance",
       [("/\\ pending' = (newDt /= dt \\/ newCs /= cs)", "/\\ pending' = (m /= \"none\")")], "temporal:Quiesces")
# A3: the inline script no longer sets data-theme: the first paint is the OS scheme.
mutant("App_M3_scriptSkipsDataTheme", "Appearance", "Appearance",
       [("/\\ dt' = IF m = \"none\" THEN dt ELSE m\n        /\\ cs' =", "/\\ dt' = dt\n        /\\ cs' =")], "NoFlash")
# A4: the script is not render-blocking: a paint can come before it.
mutant("App_M4_paintBeforeScript", "Appearance", "Appearance",
       [("/\\ phase /= \"head\" /\\ ~pending\n  /\\ flash'", "/\\ ~pending\n  /\\ flash'")], "NoFlash")
# A5: the toggle ignores the OS scheme when no mode is chosen.
mutant("App_M5_toggleIgnoresOs", "Appearance", "Appearance",
       [("LET showsDark == IF store = \"system\" THEN osDark ELSE store = \"dark\"", "LET showsDark == store = \"dark\"")], "NoDeadClick")
# A6: the toggle does not persist the mode: the observer reverts the page to the old stored mode.
mutant("App_M6_toggleNoPersist", "Appearance", "Appearance",
       [("/\\ stored' = IF StorageOn THEN new ELSE stored", "/\\ stored' = stored")], "StoreMatchesDisplay")

# --- SearchPalette --------------------------------------------------------------------------
mutant("Search_M1_leakListener", "SearchPalette", "SearchPalette",
       [("/\\ mounted' = FALSE /\\ listeners' = listeners - 1", "/\\ mounted' = FALSE /\\ listeners' = listeners")],
       "ListenerExact")
mutant("Search_M2_doubleListener", "SearchPalette", "SearchPalette",
       [("/\\ mounted' = TRUE /\\ listeners' = listeners + 1", "/\\ mounted' = TRUE /\\ listeners' = listeners + 2")],
       "ListenerExact")
mutant("Search_M3_slashInField", "SearchPalette", "SearchPalette",
       [("/\\ kind = \"slash\" /\\ ~typing                   \\* \"/\" outside a field, no modifier",
         "/\\ kind = \"slash\"")], "SlashLeftAlone")
mutant("Search_M4_slashWithModifier", "SearchPalette", "SearchPalette",
       [("/\\ kind = \"slash\" /\\ ~typing                   \\* \"/\" outside a field, no modifier",
         "/\\ kind \\in {\"slash\", \"slashMod\"} /\\ ~typing")], "SlashLeftAlone")
mutant("Search_M5_stateSurvivesShell", "SearchPalette", "SearchPalette",
       [("  /\\ mounted' = FALSE /\\ listeners' = listeners - 1\n  /\\ hasSearched' = FALSE /\\ isSearching' = FALSE\n  /\\ UNCHANGED",
         "  /\\ mounted' = FALSE /\\ listeners' = listeners - 1\n  /\\ UNCHANGED <<hasSearched, isSearching>>\n  /\\ UNCHANGED")],
       "StateDiesWithShell")
mutant("Search_M6_neverReady", "SearchPalette", "SearchPalette",
       [("lazyS' = IF chunk = \"ok\" THEN \"ready\" ELSE \"dead\"", "lazyS' = IF chunk = \"ok\" THEN \"pending\" ELSE \"dead\"")],
       "temporal:ShortcutOpens")

# --- NavMenu --------------------------------------------------------------------------------
# N1: the menu is keyed by nothing (a bare boolean would stay open across pages): isOpen ignores path.
mutant("Nav_M1_openAcrossRoutes", "NavMenu", "NavMenu",
       [("menuPath' = IF Route(p) /= Route(path) \\/ FixOnNavigate THEN \"none\" ELSE menuPath", "menuPath' = menuPath")],
       "action:RemountCloses")
# N2: the fix is applied but the open step forgets to record the visit.
mutant("Nav_M2_wrongVisit", "NavMenu", "NavMenu_fixed",
       [("/\\ menuPath' = path /\\ openedVisit' = visit /\\ ops' = ops + 1", "/\\ menuPath' = path /\\ openedVisit' = 0 /\\ ops' = ops + 1")],
       "OpenOnlyWhereOpened")

# --- Build ----------------------------------------------------------------------------------
# B1: seo.ts runs before vite build: emptyOutDir removes the sitemap it wrote.
mutant("Build_M1_seoBeforeVite", "Build", "Build",
       [('RealPlan == <<"theme", "api", "vite", "seo">>', 'RealPlan == <<"theme", "api", "seo", "vite">>')],
       "SuccessIsComplete")
# B2: build:api after vite build: pages come from the old spec, the sitemap from the new one.
mutant("Build_M2_apiAfterVite", "Build", "Build",
       [('RealPlan == <<"theme", "api", "vite", "seo">>', 'RealPlan == <<"theme", "vite", "api", "seo">>')],
       "SuccessIsComplete")
# B3: seo.ts before build:api: the sitemap lists the previous spec.
mutant("Build_M3_seoBeforeApi", "Build", "Build",
       [('RealPlan == <<"theme", "api", "vite", "seo">>', 'RealPlan == <<"theme", "vite", "seo", "api">>')],
       "SuccessIsComplete")
# Proposed gate: deploy only from a build that reported success. Holds NothingPartialShipped.
mutant("Build_G1_deployGate", "Build", "Build_deploy",
       [("Deploy == /\\ shippedBad' = (shippedBad \\/ ~Complete)", "Deploy == /\\ state = \"done\" /\\ shippedBad' = (shippedBad \\/ ~Complete)")],
       "pass")

# --- liveness mutants: the invariant checks are off, only the temporal property runs ----------
mutant("Lang_L1_redirectLoops", "Language", "Language_settles",
       [("IF d /= \"none\" /\\ d /= url", "IF d /= \"none\"")], "temporal:Settles")

# --- HeroLight ------------------------------------------------------------------------------
# H1: cleanup forgets `sleep()`: a frame stays queued for a canvas that is gone.
mutant("Hero_M1_cleanupKeepsFrame", "HeroLight", "HeroLight",
       [("LET r == Sleep(a[g])                                          \\* sleep()", "LET r == a[g]")], "DisposedIsClean")
# H2: wake() without the `frameId !== 0` guard: two frames in flight.
mutant("Hero_M2_wakeDoubleSchedules", "HeroLight", "HeroLight",
       [("Wake(r) == IF r.fid /= 0 \\/ ~CanRun(r) THEN r", "Wake(r) == IF ~CanRun(r) THEN r")], "AtMostOneFrame")
# H3: onLost cancels the event but keeps the program and does not flag the loss.
mutant("Hero_M3_lostKeepsProgram", "HeroLight", "HeroLight",
       [("!.evQ = Tail(@), !.lostFlag = TRUE, !.canc = TRUE, !.res = FALSE]", "!.evQ = Tail(@), !.canc = TRUE]")], "NoStaleProgram")
# H4: cleanup leaves the listeners installed.
mutant("Hero_M4_cleanupKeepsListeners", "HeroLight", "HeroLight",
       [("!.lis = FALSE, !.canvas = FALSE, !.res = FALSE,\n                                   !.ctx = \"gone\",", "!.canvas = FALSE, !.res = FALSE,\n                                   !.ctx = \"gone\",")], "DisposedIsClean")
# H5: a second effect run attaches without the first being cleaned up (StrictMode without cleanup).
mutant("Hero_M5_doubleAttach", "HeroLight", "HeroLight",
       [("/\\ ~AnyLive /\\ \\E h \\in Gens : a[h].st = \"none\"", "/\\ \\E h \\in Gens : a[h].st = \"none\"")], "OneActive")
# H6: onRestored does not wake the loop.
mutant("Hero_M6_restoreNoWake", "HeroLight", "HeroLight_live",
       [("IN a' = [a EXCEPT ![g] = IF built THEN Wake(r) ELSE r]", "IN a' = [a EXCEPT ![g] = r]")], "temporal:ResumesWhenVisible")
# H7: the visibility handler never sleeps AND tick() reschedules without canRun(): either guard
# alone still stops the loop eventually (the model shows they are redundant), both removed does not.
mutant("Hero_M7_visibilityNeverSleeps", "HeroLight", "HeroLight_live",
       [("IN a' = [a EXCEPT ![g] = IF hidden THEN Sleep(r) ELSE Wake(r)]", "IN a' = [a EXCEPT ![g] = Wake(r)]"),
        ("r2 == IF CanRun(r1) THEN [r1 EXCEPT !.fid = 1, !.raf = r1.raf + 1] ELSE r1", "r2 == [r1 EXCEPT !.fid = 1, !.raf = r1.raf + 1]")],
       "temporal:StopsWhenHidden")
# H8: the IntersectionObserver handler never records "off screen".
mutant("Hero_M8_ioIgnoresOffscreen", "HeroLight", "HeroLight_live",
       [("!.ioQ = FALSE, !.onScreen = a[g].ioVal]", "!.ioQ = FALSE, !.onScreen = TRUE]")], "temporal:StopsWhenOffscreen")

# --- more mutants -------------------------------------------------------------------------------
# S7: a failed chunk is retried (not what React.lazy does): DeadIsFinal would no longer describe it.
mutant("Search_M7_deadRetries", "SearchPalette", "SearchPalette",
       [("Next == Mount \\/ Unmount", "Revive == /\\ lazyS = \"dead\" /\\ lazyS' = \"unstarted\" /\\ chunk' = \"idle\"\n  /\\ UNCHANGED <<mounted, listeners, hasSearched, isSearching, intentS, lastKey, lastTyping,\n                 lastPrevented, deadShortcut, ops>>\n\nNext == Revive \\/ Mount \\/ Unmount")],
       "action:DeadIsFinal")
# B4: no fairness: the build may stall forever (a hung step).
mutant("Build_L1_noFairness", "Build", "Build",
       [("Spec == Init /\\ [][Next]_vars /\\ WF_vars(Theme \\/ Api \\/ ViteStart \\/ VitePartial \\/ ViteDone \\/ Seo \\/ Finish)", "Spec == Init /\\ [][Next]_vars")],
       "temporal:Terminates")
# H9: the visibility handler never sleeps (safety view: a frame stays queued while hidden).
mutant("Hero_M9_hiddenKeepsFrame", "HeroLight", "HeroLight",
       [("IN a' = [a EXCEPT ![g] = IF hidden THEN Sleep(r) ELSE Wake(r)]", "IN a' = [a EXCEPT ![g] = Wake(r)]")], "FrameImpliesRunnable")
