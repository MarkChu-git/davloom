import { createApp } from "@davloom/api/app";
import { memoryInstance } from "@davloom/api/testing";
import { Overview, routeContract } from "@davloom/schema";
import { Schema } from "effect";
import { beforeAll, describe, expect, it } from "vitest";
import { EXAMPLES } from "./examples";
import { requestOf } from "./requests";
import { OPERATIONS, successOf, type Operation } from "./spec";

// The reference's examples against the real app (apps/api createApp) on an in-memory instance:
// each example request is sent as the page writes it, only the ids and the export swapped for the
// ones this instance made, and must succeed; each example answer must be of its schema and have
// the fields the server's answer has. A reader who copies an example gets what the page shows.

const ORIGIN = "https://files.example.com";
const SECRET = "site-examples-test-secret-0123456789abcdef";

type Json = unknown;
const isRecord = (value: Json): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const recordOf = (value: Json): Record<string, Json> => (isRecord(value) ? value : {});

const operation = (id: string): Operation => {
  const found = OPERATIONS.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};
const contractOf = ({ method, path }: Operation) => {
  const contract = routeContract(method, path.replace(/\{([^}]+)\}/g, ":$1"));
  if (contract === undefined) throw new Error(`No contract for ${method} ${path}`);
  return contract;
};

/**
 * The names of the fields in a value, level by level; an array is what its first item is. Maps
 * from any name (a backend's settings, an import's counts, the OpenAPI document) are left out, and
 * so is `measuredAt`, which only a real S3 backend sets: the storage here is memory.
 */
const shapeOf = (value: Json): Json => {
  if (Array.isArray(value)) return value.length === 0 ? [] : [shapeOf(value[0])];
  if (!isRecord(value)) return null;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([name]) => name !== "config" && name !== "measuredAt")
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, inner]) => [name, shapeOf(inner)]),
  );
};

/** Every operation, in an order in which each finds what it needs. */
const ORDER = [
  "getHealth",
  "getRegistration",
  "postRegistration",
  "postVerify",
  "getMe",
  "getInstance",
  "postBackends",
  "getBackends",
  "patchBackendsId",
  "postBackendsCheck",
  "postBackendsIdVerify",
  "putSettingsStorage",
  "getSettingsStorage",
  "postMounts",
  "getMounts",
  "patchMountsId",
  "postKeys",
  "getKeys",
  "patchKeysId",
  "getOverview",
  "getOperations",
  "getAudit",
  "getOpenapiJson",
  "postExport",
  "postRegistrationImport",
  "deleteKeysId",
  "deleteMountsId",
  "deleteBackendsId",
] as const;
/** The operations whose answer has fields of any name, which no two instances share. */
const MAPS: readonly string[] = ["getOpenapiJson", "postRegistrationImport"];
/** Lists this short test leaves empty on the server. */
const EMPTY_LISTS: Readonly<Record<string, string>> = { getOperations: "errors" };

const appOf = () =>
  createApp({ instance: () => memoryInstance(ORIGIN, SECRET, ["durable-object", "s3"]) });

const answers = new Map<string, { status: number; body: Json }>();

beforeAll(async () => {
  const app = appOf();
  let cookie = "";
  // What this instance made: the last id of each group of routes, and the id each example shows.
  const made = new Map<string, string>();
  const madeFor = new Map<string, string>();

  const send = async (op: Operation, to: ReturnType<typeof appOf>, given?: Json) => {
    const data = requestOf(op);
    const group = op.path.split("/")[2] ?? "";
    const id = made.get(group) ?? "";
    let body = data.body === undefined ? undefined : JSON.stringify(data.body);
    for (const [shown, own] of madeFor) body = body?.replaceAll(shown, own);
    // A body given here is this instance's own, so nothing in it is an example's.
    if (given !== undefined) body = JSON.stringify(given);
    const headers = new Headers();
    if (data.session) headers.set("cookie", cookie);
    if (data.write) {
      headers.set("origin", ORIGIN);
      headers.set("content-type", "application/json");
    }
    const response = await to.handle(
      new Request(`${ORIGIN}${data.path.replace("<id>", id)}`, {
        method: data.method,
        headers,
        ...(body === undefined ? {} : { body }),
      }),
    );
    const answer: Json = await response.json();
    answers.set(op.id, { status: response.status, body: answer });
    return answer;
  };

  const signIn = async () => {
    const { username, password } = recordOf(EXAMPLES["postRegistration"]?.body);
    const response = await app.handle(
      new Request(`${ORIGIN}/api/auth/sign-in/username`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ username, password }),
      }),
    );
    cookie = response.headers
      .getSetCookie()
      .map((line) => line.split(";")[0])
      .join("; ");
  };

  for (const id of ORDER) {
    const op = operation(id);
    if (id === "postRegistrationImport") {
      // An import opens a real export, on an instance no one has registered at.
      await send(op, appOf(), answers.get("postExport")?.body);
      continue;
    }
    const answer = recordOf(await send(op, app));
    if (id === "postRegistration") await signIn();
    if (op.method === "POST" && typeof answer["id"] === "string" && op.body !== undefined) {
      made.set(op.path.split("/")[2] ?? "", answer["id"]);
      madeFor.set(String(recordOf(EXAMPLES[id]?.response)["id"]), answer["id"]);
    }
  }
});

describe("the examples", () => {
  it("are written for every operation, and for nothing else", () => {
    const ids = OPERATIONS.map((op) => op.id).toSorted();
    expect(Object.keys(EXAMPLES).toSorted()).toEqual(ids);
    expect([...ORDER].toSorted()).toEqual(ids);
  });

  describe.each(OPERATIONS.map((op) => [op.id, op] as const))("of %s", (id, op) => {
    it("send a request the server takes", () => {
      const { status, body } = answers.get(id) ?? { status: 0, body: "never sent" };
      expect(status, JSON.stringify(body)).toBe(contractOf(op).status);
    });

    it("send a body and a query of the operation's schema, with no other field", () => {
      const { body, query } = contractOf(op);
      const strict = { onExcessProperty: "error" } as const;
      const example = EXAMPLES[id];
      expect(example?.body === undefined).toBe(body === undefined);
      if (body !== undefined) {
        expect(() => Schema.decodeUnknownSync(body)(example?.body, strict)).not.toThrow();
      }
      if (example?.query !== undefined) {
        if (query === undefined) throw new Error(`${id} takes no query`);
        expect(() => Schema.decodeUnknownSync(query)(example.query, strict)).not.toThrow();
      }
    });

    it("show an answer of the operation's schema, with the fields the server answers", () => {
      const { response } = contractOf(op);
      const shown = successOf(op)?.example;
      expect(() =>
        Schema.decodeUnknownSync(response)(shown, { onExcessProperty: "error" }),
      ).not.toThrow();
      if (MAPS.includes(id)) return;
      const without = (value: Json): Json => {
        const empty = EMPTY_LISTS[id];
        return empty === undefined ? value : { ...recordOf(value), [empty]: [] };
      };
      expect(shapeOf(without(shown))).toEqual(shapeOf(answers.get(id)?.body));
    });
  });

  it.each(OPERATIONS.map((op) => [op.id, op] as const))(
    "of %s name the session cookie exactly when the server asks for a session",
    async (_id, op) => {
      const { method, path, body, session } = requestOf(op);
      const response = await appOf().handle(
        new Request(`${ORIGIN}${path.replace("<id>", "none")}`, {
          method,
          headers: { "content-type": "application/json", origin: ORIGIN },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
      expect(response.status === 401).toBe(session);
    },
  );

  it("of getOverview total the backends it lists, as of the oldest count", () => {
    const { usage, backends } = Schema.decodeUnknownSync(Overview)(
      EXAMPLES["getOverview"]?.response,
    );
    const each = (name: "files" | "collections" | "bytes" | "measuredAt") =>
      backends.flatMap((backend) => backend.usage?.[name] ?? []);
    for (const name of ["files", "collections", "bytes"] as const) {
      expect(usage?.[name], name).toBe(each(name).reduce((sum, value) => sum + value, 0));
    }
    expect(usage?.measuredAt).toBe(Math.min(...each("measuredAt")));
  });

  it("hold no stand-in made from a type", () => {
    for (const op of OPERATIONS) {
      expect(JSON.stringify([op.body?.example, successOf(op)?.example]), op.id).not.toContain(
        '"string"',
      );
    }
  });
});
