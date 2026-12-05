import { createMemoryStorage } from "/home/user/davloom/packages/core/src/memory-storage";
import { createWebDavHandler } from "/home/user/davloom/packages/webdav/src/handler";
import { createMemoryLockStore } from "/home/user/davloom/packages/webdav/src/locks";
const O = "https://dav.example/dav";
const storage = createMemoryStorage({});
const handler = createWebDavHandler({ basePath: "/dav", storage, locks: createMemoryLockStore() });
const dav = (m: string, p: string, init: RequestInit = {}) =>
  handler(new Request(O + p, { method: m, ...init }));
const LOCK = `<?xml version="1.0"?><D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>`;
await dav("MKCOL", "/A");
await dav("MKCOL", "/B");
await dav("PUT", "/B/x", { body: "old" });
const lock = await dav("LOCK", "/B/x", { body: LOCK, headers: { depth: "0" } });
const token = lock.headers.get("lock-token")!;
console.log("LOCK /B/x:", lock.status);
// move folder /A over folder /B, submitting the token of the lock that sits on the replaced member /B/x
const mv = await dav("MOVE", "/A", {
  headers: { destination: O + "/B", overwrite: "T", if: `</dav/B/x> (${token})` },
});
console.log("MOVE /A -> /B:", mv.status, "| /B/x exists:", (await dav("HEAD", "/B/x")).status);
const pf = await dav("PROPFIND", "/B", { headers: { depth: "1" } });
console.log("PROPFIND /B shows lockdiscovery for x?", (await pf.text()).includes("activelock"));
const put = await dav("PUT", "/B/x", { body: "new" });
console.log(
  "PUT /B/x (new file, no token):",
  put.status,
  await put.text().then((t) => t.slice(0, 120)),
);
