# Registration.tla mutants. Each removes or weakens the code guard named in the comment.
R = "Registration"
TRIG_REG = ("/\\ users = {}                              \\* trigger passes", "/\\ TRUE")
TRIG_IMP = ("/\\ users = {}\n          /\\ users' = users \\union {a} /\\ accounts'", "/\\ TRUE\n          /\\ users' = users \\union {a} /\\ accounts'")
for prop in ("OneOwner", "HonestAnswer", "Exclusive"):
    # migration 0005 trigger `user_single_owner` removed, on both the sign-up and the import write
    MUTANTS[f"Registration_NoTrigger_{prop}"] = (R, "Registration.cfg", [TRIG_REG, TRIG_IMP], prop)
MUTANTS["Registration_Reopen_ClosedForever"] = (R, "Registration.cfg", [TRIG_REG, TRIG_IMP,
    ("          /\\ users' = users \\union {a}\n          /\\ pc' = [pc EXCEPT ![a] = \"link\"]",
     "          /\\ users' = {a}\n          /\\ pc' = [pc EXCEPT ![a] = \"link\"]")], "ClosedForever")
MUTANTS["Registration_ImportSkipsToken"] = (R, "Registration_token_noimp.cfg", [
    ("IToken(a) == /\\ pc[a] = \"token\"\n    /\\ IF TokenOk(a)", "IToken(a) == /\\ pc[a] = \"token\"\n    /\\ IF TRUE")], "TokenGuard")
MUTANTS["Registration_RegisterSkipsToken"] = (R, "Registration_token.cfg", [
    ("RToken(a) == /\\ pc[a] = \"token\"\n    /\\ IF TokenOk(a)", "RToken(a) == /\\ pc[a] = \"token\"\n    /\\ IF TRUE")], "TokenGuard")
MUTANTS["Registration_NoOrphanDrop"] = (R, "Registration_orphan_regonly.cfg", [
    ("/\\ records' = records \\ snap[a]", "/\\ records' = records")], "NoAdoption")
MUTANTS["Registration_LyingAnswer"] = (R, "Registration.cfg", [
    ("\\/ /\\ users # {}                              \\* trigger ABORT -> closed\n          /\\ Finish(a, \"closed\")",
     "\\/ /\\ users # {}                              \\* trigger ABORT -> closed\n          /\\ Finish(a, \"registered\")")], "HonestAnswer")
MUTANTS["Registration_ImportWritesNoLogin"] = (R, "Registration.cfg", [
    ("/\\ users' = users \\union {a} /\\ accounts' = accounts \\union {a}", "/\\ users' = users \\union {a} /\\ accounts' = accounts")], "OwnerCanSignIn")

# KeyScope.tla mutants (on the atomic variant, so each one removes exactly one guard)
K = "KeyScope"
MUTANTS["KeyScope_NoMountInUse"] = (K, "KeyScope_atomic.cfg", [
    ("LimitedTo(n) == \\E k \\in keys : n \\in k.scope", "LimitedTo(n) == FALSE")], "NoForeignReach")
NOCHECK_CREATE = [
    ("/\\ (~CheckOnCreate) \\/ (\"a\" \\in {mname[i] : i \\in Live})", "/\\ TRUE"),
    ("\\/ /\\ CheckOnCreate /\\ \"a\" \\notin {mname[i] : i \\in Live}", "\\/ /\\ FALSE")]
MUTANTS["KeyScope_NoExistsCheckOnCreate_Foreign"] = (K, "KeyScope_atomic.cfg", NOCHECK_CREATE, "NoForeignReach")
MUTANTS["KeyScope_NoExistsCheckOnCreate_Dangling"] = (K, "KeyScope_atomic.cfg", NOCHECK_CREATE, "NoDanglingScope")
# the real code's check-then-act, with the rename write letting the old name dangle
MUTANTS["KeyScope_RenameIgnoresKeys"] = (K, "KeyScope_atomic.cfg", [
    ("/\\ \"b\" \\notin {mname[i] : i \\in Live}\n                       /\\ mname' = [mname EXCEPT ![1] = \"b\"]\n                    \\/ /\\ \\/ mname[1] = NONE\n                          \\/ (CheckOnChange /\\ LimitedTo(mname[1]))",
     "/\\ \"b\" \\notin {mname[i] : i \\in Live}\n                       /\\ mname' = [mname EXCEPT ![1] = \"b\"]\n                    \\/ /\\ \\/ mname[1] = NONE\n                          \\/ FALSE"),
    ("/\\ mname[1] # NONE /\\ ~(CheckOnChange /\\ LimitedTo(mname[1]))\n                       /\\ \"b\"", "/\\ mname[1] # NONE\n                       /\\ \"b\"")], "NoForeignReach")

# KeyUse.tla mutants
U = "KeyUse"
MUTANTS["KeyUse_SlidingTTL"] = (U, "KeyUse_oneisolate.cfg", [
    ("IF SlidingTTL /\\ e.kind = \"valid\"", "IF TRUE /\\ e.kind = \"valid\"")], "RevokeBound")
MUTANTS["KeyUse_NoExpiryCheck"] = (U, "KeyUse.cfg", [
    ("((~ChecksExpiry) \\/ start[r] < ExpAt)", "TRUE")], "ExpiryBound")
MUTANTS["KeyUse_TTLFromSetTime"] = (U, "KeyUse.cfg", [
    ("[kind |-> cred[r], until |-> start[r] + TTL]]", "[kind |-> cred[r], until |-> clock + TTL]]")], "RevokeBound")
MUTANTS["KeyUse_NeverClearsLocal_FixedModel"] = (U, "KeyUse_fixed.cfg", [
    ("/\\ rv = \"clear\" /\\ cache' = [cache EXCEPT ![1] = NoEntry] /\\ rv' = \"done\"", "/\\ rv = \"clear\" /\\ cache' = cache /\\ rv' = \"done\"")], "LocalRevokeImmediate")

# StepUp.tla mutants
S = "StepUp"
MUTANTS["StepUp_GateDoesNotCheckFresh"] = (S, "StepUp.cfg", [
    ("/\\ (~ChecksFresh) \\/ Fresh(verifiedAt[s], clock)", "/\\ TRUE")], "FreshAtCheck")
MUTANTS["StepUp_HandlerDoesNotReadSession"] = (S, "StepUp.cfg", [
    ("/\\ (~RechecksSession) \\/ chk.s \\in live", "/\\ TRUE")], "SessionAliveAtAct")
MUTANTS["StepUp_RevokeOthersDoesNothing"] = (S, "StepUp_revoking.cfg", [
    ("/\\ live' = IF RevokeOthers THEN {chk.s} ELSE live", "/\\ live' = live")], "NoStaleSessionAfterPasswordChange")
MUTANTS["StepUp_FixedHandlerStillStale"] = (S, "StepUp_fixexec.cfg", [
    ("/\\ (~ActRechecksFresh) \\/ Fresh(verifiedAt[chk.s], clock)", "/\\ TRUE")], "FreshAtExecution")

# Attempts.tla mutants
A = "Attempts"
MUTANTS["Attempts_ReadThenWrite"] = (A, "Attempts_nonatomic.cfg", [], "AtMostMaxPerWindow")
MUTANTS["Attempts_LockedAttemptsExtendLock"] = (A, "Attempts.cfg", [
    ("IF r.count < MAX \\/ ExtendOnLockedAttempts THEN now", "IF TRUE THEN now")], "LockNotExtended")
MUTANTS["Attempts_LockNeverLifts"] = (A, "Attempts.cfg", [
    ("Expired(r, now) == r.present /\\ now - r.last >= LOCK", "Expired(r, now) == FALSE")], "LockLifts")
MUTANTS["Attempts_OffByOne"] = (A, "Attempts.cfg", [
    ("IF new.count <= MAX\n", "IF new.count <= MAX + 1\n")], "AtMostMaxPerWindow")

# Audit.tla mutants
D = "Audit"
MUTANTS["Audit_AuditBeforeAction"] = (D, "Audit_faults.cfg", [
    ("/\\ pc[r] = \"new\" /\\ ~AuditFirst\n    /\\ committed'", "/\\ pc[r] = \"new\"\n    /\\ committed'"),
    ("/\\ pc[r] = \"committed\" /\\ ~AuditFirst\n    /\\ \\/ audits'", "/\\ pc[r] = \"committed\"\n    /\\ \\/ audits'"),
    ("AuditA(r) == /\\ AuditFirst /\\ pc[r] = \"new\"", "AuditA(r) == /\\ TRUE /\\ pc[r] = \"new\"")], "NoPhantomAudit")
MUTANTS["Audit_AuditedTwice"] = (D, "Audit.cfg", [
    ("\\/ audits' = [audits EXCEPT ![r] = @ + 1]\n       \\/ /\\ FaultsPossible", "\\/ audits' = [audits EXCEPT ![r] = @ + 2]\n       \\/ /\\ FaultsPossible")], "AtMostOnce")
