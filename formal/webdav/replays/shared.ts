import { createMemoryStorage } from "/home/user/davloom/packages/core/src/memory-storage";
import { createWebDavHandler } from "/home/user/davloom/packages/webdav/src/handler";
import { createMemoryLockStore } from "/home/user/davloom/packages/webdav/src/locks";
const O = "https://dav.example/dav";
const handler = createWebDavHandler({
  basePath: "/dav",
  storage: createMemoryStorage({}),
  locks: createMemoryLockStore(),
});
const dav = (m: string, p: string, init: RequestInit = {}) =>
  handler(new Request(O + p, { method: m, ...init }));
const LOCK = `<?xml version="1.0"?><D:lockinfo xmlns:D="DAV:"><D:lockscope><D:shared/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>`;
await dav("PUT", "/f", { body: "x" });
const t1 = (await dav("LOCK", "/f", { body: LOCK, headers: { depth: "0" } })).headers.get(
  "lock-token",
)!;
const t2 = (await dav("LOCK", "/f", { body: LOCK, headers: { depth: "0" } })).headers.get(
  "lock-token",
)!;
console.log(
  "holder of shared lock 1 writes with its own token only:",
  (await dav("PUT", "/f", { body: "y", headers: { if: `(${t1})` } })).status,
);
console.log(
  "holder of both tokens writes:",
  (await dav("PUT", "/f", { body: "y", headers: { if: `(${t1}) (${t2})` } })).status,
);
