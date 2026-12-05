// Scratch: how verifyApiKey reads key metadata that is not the {access, paths} object.
import { Effect, Layer } from "effect";
import { Records, verifyApiKey, hashApiKey } from "/home/user/davloom/packages/core/src/instance";

const KEY = "dav_" + "x".repeat(40);
const hash = await hashApiKey(KEY);
for (const metadata of [
  null,
  5,
  true,
  [],
  ["/files"],
  {},
  { access: "read-write" },
  { access: "read-write", paths: "x" },
  { access: "read-write", paths: [] },
  "{bad",
  { access: "read-write", paths: ["/files"] },
]) {
  const records: any = {
    apiKeys: {
      findByHash: async () => ({
        id: "k",
        name: "k",
        start: null,
        enabled: true,
        expiresAt: null,
        createdAt: new Date(),
        metadata,
        lastUsedAt: new Date(),
      }),
      recordUse: async () => {},
    },
  };
  const exit = await Effect.runPromise(
    Effect.provide(verifyApiKey(KEY, Date.now()), Layer.succeed(Records, records)),
  );
  console.log(JSON.stringify(metadata).padEnd(40), "->", JSON.stringify(exit));
}
