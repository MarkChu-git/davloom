// Scratch: which Better Auth paths that Davloom lets the Dashboard reach, and that need step-up
// or confirm (i.e. are sensitive), leave NO audit event when they succeed?
import { authAuditEntry } from "/home/user/davloom/apps/api/src/app";
import { AUTH_ACTIONS } from "/home/user/davloom/apps/api/src/verification";
import { verificationLevel } from "/home/user/davloom/packages/laws/src/index";

for (const [path, effect] of Object.entries(AUTH_ACTIONS)) {
  const req = new Request(`http://localhost/api/auth${path}`, { method: "POST" });
  const res = new Response(JSON.stringify({ status: true }), { status: 200 });
  const entry = await authAuditEntry(path, req, res);
  const level = effect === "public" ? "public" : verificationLevel(effect as never);
  console.log(
    `${path.padEnd(42)} effect=${String(effect).padEnd(10)} level=${String(level).padEnd(8)} audit=${entry ? entry.action + "/" + (entry.target ?? "") : "NONE"}`,
  );
}
