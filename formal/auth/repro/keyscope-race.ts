// Scratch: drive the REAL createKey / removeMount / createMount with in-memory Ports whose every
// IO call yields for a random 0-2 ms, and count runs where a key ends up reaching a Mount that is
// not the one it was made for. Not part of the repo.
import { Effect, Layer } from "effect";
import * as core from "/home/user/davloom/packages/core/src/instance";
import {
  StorageOpener,
  Records,
  Identity,
  InstanceConfig,
} from "/home/user/davloom/packages/core/src/instance";
import { CredentialCipher } from "/home/user/davloom/packages/core/src/credentials";
import { createMemoryStorage } from "/home/user/davloom/packages/core/src/memory-storage";

const tick = () => new Promise<void>((r) => setTimeout(r, Math.floor(Math.random() * 3)));

async function trial() {
  const backend = {
    id: "b1",
    name: "Default",
    kind: "memory",
    config: {},
    secretKey: null,
    createdAt: new Date(),
  };
  const mounts = [
    {
      id: "m1",
      name: "photos",
      backendId: "b1",
      backendKind: "memory",
      root: "",
      createdAt: new Date(),
    },
  ];
  const keys: any[] = [];
  const records: any = {
    users: { count: async () => 1 },
    backends: {
      list: async () => {
        await tick();
        return [backend];
      },
    },
    mounts: {
      list: async () => {
        await tick();
        return mounts.map((m) => ({ ...m }));
      },
      create: async (r: any) => {
        await tick();
        if (mounts.some((m) => m.name === r.name))
          throw new Error("UNIQUE constraint failed: mounts.name");
        mounts.push({ ...r, backendKind: "memory", createdAt: new Date() });
      },
      remove: async (id: string) => {
        await tick();
        const i = mounts.findIndex((m) => m.id === id);
        if (i < 0) return false;
        mounts.splice(i, 1);
        return true;
      },
      rename: async () => true,
      retarget: async () => true,
    },
    apiKeys: {
      list: async () => {
        await tick();
        return keys.map((k) => ({ ...k }));
      },
      findByHash: async () => null,
      remove: async () => true,
      rename: async () => true,
      recordUse: async () => {},
    },
  };
  const identity: any = {
    createApiKey: async (d: any) => {
      await tick();
      const id = crypto.randomUUID();
      keys.push({
        id,
        name: d.name,
        start: null,
        enabled: true,
        expiresAt: null,
        createdAt: new Date(),
        metadata: d.metadata,
        lastUsedAt: null,
      });
      return { id, key: "dav_x" };
    },
  };
  const layer = Layer.mergeAll(
    Layer.succeed(Records, records),
    Layer.succeed(Identity, identity),
    Layer.succeed(StorageOpener, { open: () => createMemoryStorage() as any }),
    Layer.succeed(InstanceConfig, { storageKinds: ["memory"] } as any),
    Layer.succeed(CredentialCipher, {} as any),
  );
  const run = <A, E>(e: Effect.Effect<A, E, any>) =>
    Effect.runPromiseExit(Effect.provide(e, layer as any));
  // Two concurrent admin requests, as from two tabs.
  const [ck, rm] = await Promise.all([
    run(
      core.createKey("u1", {
        name: "k",
        access: "read-only",
        expiresInDays: null,
        paths: ["/photos"],
      }),
    ),
    run(core.removeMount("m1")),
  ]);
  // Later the owner creates a new Mount that takes the freed name.
  await run(core.createMount({ name: "photos", backendId: "b1", root: "" }));
  const key = keys[0];
  const foreign = key !== undefined && mounts.some((m) => m.name === "photos" && m.id !== "m1");
  return { created: ck._tag === "Success", removed: rm._tag === "Success", foreign };
}

let both = 0,
  foreign = 0;
const N = 400;
for (let i = 0; i < N; i++) {
  const r = await trial();
  if (r.created && r.removed) both++;
  if (r.foreign) foreign++;
}
console.log(
  JSON.stringify({ trials: N, keyCreatedAndMountRemoved: both, keyReachesForeignMount: foreign }),
);
