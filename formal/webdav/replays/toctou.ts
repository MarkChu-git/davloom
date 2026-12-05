// Scratch: replays the TLC traces against the real handler (memory storage + memory lock store,
// the same LockStore contract as the SQL store). Not part of the repo.
import { createMemoryStorage } from "/home/user/davloom/packages/core/src/memory-storage";
import { createWebDavHandler } from "/home/user/davloom/packages/webdav/src/handler";
import { createMemoryLockStore } from "/home/user/davloom/packages/webdav/src/locks";

const O = "https://dav.example/dav";
const mk = () => {
  const storage = createMemoryStorage({});
  const handler = createWebDavHandler({
    basePath: "/dav",
    storage,
    locks: createMemoryLockStore(),
  });
  const dav = (m: string, p: string, init: RequestInit = {}) =>
    handler(new Request(O + p, { method: m, ...init }));
  return { storage, dav };
};
const LOCK = `<?xml version="1.0"?><D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockinfo>`;
const body = async (r: Response) => (await r.text()).slice(0, 60);

// (1) PUT streams its body after the lock check: a LOCK granted during the upload does not stop it.
{
  const { dav } = mk();
  await dav("PUT", "/f", { body: "v0" });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const slow = new ReadableStream<Uint8Array>({
    async start(c) {
      c.enqueue(new TextEncoder().encode("A-"));
      await gate;
      c.enqueue(new TextEncoder().encode("late"));
      c.close();
    },
  });
  const put = dav("PUT", "/f", {
    body: slow,
    duplex: "half",
    headers: { "content-length": "6" },
  } as RequestInit);
  await new Promise((r) => setTimeout(r, 20));
  const lock = await dav("LOCK", "/f", { body: LOCK, headers: { depth: "0" } });
  console.log("(1) LOCK during upload:", lock.status);
  release();
  const putRes = await put;
  console.log(
    "(1) PUT finished:",
    putRes.status,
    "content now:",
    await body(await dav("GET", "/f")),
  );
}

// (2) If-None-Match: * (create-only) PUTs race: both pass stat()==null, both write
{
  const { dav } = mk();
  const gates: Array<() => void> = [];
  const slowBody = (text: string) =>
    new ReadableStream<Uint8Array>({
      async start(c) {
        await new Promise<void>((r) => gates.push(r));
        c.enqueue(new TextEncoder().encode(text));
        c.close();
      },
    });
  const p1 = dav("PUT", "/n", {
    body: slowBody("client-1"),
    duplex: "half",
    headers: { "if-none-match": "*", "content-length": "8" },
  } as RequestInit);
  const p2 = dav("PUT", "/n", {
    body: slowBody("client-2"),
    duplex: "half",
    headers: { "if-none-match": "*", "content-length": "8" },
  } as RequestInit);
  await new Promise((r) => setTimeout(r, 20));
  gates.forEach((g) => g());
  const [a, b] = await Promise.all([p1, p2]);
  console.log(
    "(2) create-only PUTs:",
    a.status,
    b.status,
    "content:",
    await body(await dav("GET", "/n")),
  );
}

// (3) DELETE-then-LOCK race: a lock granted after storage.remove must survive the DELETE. The
// write guard now refuses that LOCK (423) while the DELETE runs.
{
  const { dav, storage } = mk();
  await dav("PUT", "/g", { body: "x" });
  const realRemove = storage.remove.bind(storage);
  let done!: () => void;
  const hold = new Promise<void>((r) => (done = r));
  let removed!: () => void;
  const removedSignal = new Promise<void>((r) => (removed = r));
  storage.remove = async (p) => {
    const r = await realRemove(p);
    removed();
    await hold;
    return r;
  }; // the await between storage.remove and removeTree
  const del = dav("DELETE", "/g");
  await removedSignal;
  const lock = await dav("LOCK", "/g", { body: LOCK, headers: { depth: "0" } });
  const token = lock.headers.get("lock-token");
  console.log("(3) LOCK after storage.remove:", lock.status, token);
  done();
  console.log("(3) DELETE:", (await del).status);
  const put = await dav("PUT", "/g", { body: "intruder" });
  console.log(
    "(3) PUT without token on the 'locked' resource:",
    put.status,
    "(423 expected if the lock survived)",
  );
}
