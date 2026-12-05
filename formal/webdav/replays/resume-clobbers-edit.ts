import { createMemoryPropertyStore } from "/home/user/davloom/packages/core/src/property-store";
import { createObjectStoreStorage } from "/home/user/davloom/packages/storage/src/object-store";
import { createMemoryDriver } from "/home/user/davloom/packages/storage/src/testing/memory-driver";

const text = (v: string) => new Blob([v]).stream();
const driver = createMemoryDriver();
const storage = createObjectStoreStorage({
  driver,
  prefix: "dav/",
  properties: createMemoryPropertyStore(),
});
await storage.createCollection(["src"]);
driver.seed("dav/src/a", "A-original");
driver.seed("dav/src/b", "B-original");
// 1. MOVE /src -> /dst; the delete of the source keys fails (503): src keeps its objects, dst is whole
driver.failWhen((call: string) => (call === "delete" ? "unavailable" : null));
console.log(
  "first MOVE:",
  JSON.stringify(await storage.move(["src"], ["dst"], { overwrite: true })),
);
driver.failWhen(null);
// 2. another client sees a complete /dst, edits dst/a and deletes dst/b
console.log("PUT dst/a:", (await storage.write(["dst", "a"], text("A-EDITED-BY-USER"), {})).ok);
console.log("DELETE dst/b:", (await storage.remove(["dst", "b"])).ok);
// 3. the first client retries MOVE (Overwrite: T, as clients send by default)
console.log(
  "retry MOVE:",
  JSON.stringify(await storage.move(["src"], ["dst"], { overwrite: true })),
);
for (const k of ["a", "b"]) {
  const r = await storage.read(["dst", k]);
  console.log(`dst/${k} =`, r.ok ? await new Response(r.value.body).text() : r.failure);
}
