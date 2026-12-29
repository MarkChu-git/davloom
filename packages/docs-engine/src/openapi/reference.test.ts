import { describe, expect, it } from "vitest";
import { PETSTORE } from "./petstore.testing";
import { readOpenApi, refusalOf, slugOf, successOf, type Operation } from "./reference";
import { createRequests } from "./requests";

const reference = readOpenApi(PETSTORE);
const operation = (id: string, from = reference): Operation => {
  const found = from.operations.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};

const body = (media: object) =>
  readOpenApi({
    paths: { "/x": { post: { requestBody: { content: { "application/json": media } } } } },
  }).operations[0]?.body;
const text = '{"q": 1}';

const content = (example: unknown) => ({
  "application/json": {
    schema: { type: ["string", "null"], example: "x" },
    ...(example === undefined ? {} : { example }),
  },
});

const page = (required: boolean) =>
  readOpenApi({
    paths: {
      "/x": {
        get: {
          parameters: [
            { name: "page", in: "query", required, schema: { type: "integer", default: 2 } },
          ],
        },
      },
    },
  }).operations[0]?.exampleQuery;

/** The example of each answer, where the host has one of its own for the operation. */
const answersOf = (responses: object) =>
  readOpenApi(
    { paths: { "/x": { get: { operationId: "x", responses } } } },
    { examples: { x: { response: "host" } } },
  ).operations[0]?.responses.map(({ status, example }) => [status, example]);

const readWith = (example: unknown, examples = {}) =>
  readOpenApi(
    {
      paths: {
        "/x": {
          post: {
            operationId: "x",
            requestBody: { content: content(example) },
            responses: { "200": { content: content(example) } },
          },
        },
      },
    },
    { examples },
  ).operations[0];

describe("the operations of a document", () => {
  it("are all there, grouped by their first tag in the order of the document's tags", () => {
    expect(
      reference.groups.map((group) => [group.title, group.operations.map(({ id }) => id)]),
    ).toEqual([
      ["Pets", ["getPet", "savePet", "hasPet", "addPhoto"]],
      ["Orders", ["listOrders", "placeOrder"]],
      ["Other", ["health"]],
    ]);
  });

  it("take the host's titles, groups and order", () => {
    const own = readOpenApi(PETSTORE, {
      titles: { getPet: "A pet" },
      groupOf: ({ id, path, tags }) =>
        id === "health" ? "Up" : `${path.split("/")[1]} ${tags[0]}`,
      groupOrder: ["Up"],
    });
    expect(own.groups.map((group) => group.title)).toEqual(["Up", "orders Orders", "pets Pets"]);
    expect(operation("getPet", own).title).toBe("A pet");
    expect(operation("savePet", own).title).toBe("Save a pet");
    expect(operation("health", own).title).toBe("health");
  });

  it.each([
    ["listOrders", ["keyInQuery"]],
    ["placeOrder", ["keyInHeader", "cookie"]],
    ["getPet", ["token"]],
    ["hasPet", ["basic"]],
    // An empty choice among the others lets a call without any in.
    ["health", []],
  ])("%s asks for %j", (id, security) => {
    expect(operation(id).security).toEqual(security);
    expect(operation(id).isPublic).toBe(security.length === 0);
  });

  it("ask for the document's security where the host says they do", () => {
    expect(
      operation("health", readOpenApi(PETSTORE, { needSecurity: ["health"] })).security,
    ).toEqual(["token"]);
    const open = readOpenApi({ paths: { "/x": { get: {} } } }, { needSecurity: ["get/x"] });
    expect(open.operations[0]?.isPublic).toBe(true);
  });

  it("have the path's parameters and their own, their own over the path's", () => {
    const get = operation("getPet");
    expect(get.pathParameters).toMatchObject([
      { name: "petId", type: "integer", required: true, description: "The pet's number." },
    ]);
    expect(get.examplePath).toEqual({ petId: "7" });
    expect(get.headerParameters.map(({ name }) => name)).toEqual([
      "X-Trace",
      "X-Optional",
      "Accept",
    ]);
    const put = operation("savePet");
    expect(put.pathParameters).toMatchObject([{ name: "petId", type: "string" }]);
    expect(put.examplePath).toEqual({});
    expect(put.isDeprecated).toBe(true);
    expect(get.isDeprecated).toBe(false);
    expect(operation("listOrders").exampleQuery).toEqual({ "page size": "page%20size=20" });
  });

  it("read a parameter that is JSON, and an example that is not text", () => {
    const [found] = readOpenApi({
      paths: {
        "/x": {
          get: {
            parameters: [
              {
                name: "filter",
                in: "query",
                content: { "application/json": { schema: { type: "object" }, example: { a: 1 } } },
              },
              { name: "on", in: "query", schema: { type: "boolean", example: false } },
              { name: "none", in: "query", example: null, schema: {} },
              { in: "query" },
            ],
          },
        },
      },
    }).operations;
    expect(found?.queryParameters.map(({ name, type }) => [name, type])).toEqual([
      ["filter", "object"],
      ["on", "boolean"],
      ["none", "any"],
      ["", "any"],
    ]);
    expect(found?.exampleQuery).toEqual({ filter: "filter=%7B%22a%22%3A1%7D", on: "on=false" });
  });

  it("read a body of any type that is JSON, and name one that is not", () => {
    expect(operation("placeOrder").body).toMatchObject({
      mediaType: "application/vnd.pets+json",
      type: "Order",
      example: { pet: 7 },
    });
    expect(operation("savePet").body?.fields.map(({ name }) => name)).not.toContain("id");
    expect(operation("addPhoto")).toMatchObject({
      body: undefined,
      otherBody: "multipart/form-data",
    });
    expect(operation("getPet").otherBody).toBeUndefined();
  });

  it("have the host's answer where the default is the answer of success", () => {
    const answer = {
      description: "",
      content: { "application/json": { schema: { type: "string" } } },
    };
    expect(answersOf({ default: answer })).toEqual([["default", "host"]]);
    expect(answersOf({ "200": answer, default: answer })).toEqual([
      ["200", "host"],
      ["default", "string"],
    ]);
  });

  it("have the host's examples before the document's, and the document's before a made one", () => {
    const own = readOpenApi(PETSTORE, {
      examples: {
        placeOrder: { body: { pet: 1 }, response: { pet: 2 } },
        listOrders: { query: { after: "x" } },
        health: {},
      },
    });
    expect(operation("placeOrder", own).body?.example).toEqual({ pet: 1 });
    expect(successOf(operation("placeOrder", own))?.example).toEqual({ pet: 2 });
    expect(operation("listOrders", own).exampleQuery).toEqual({ after: "after=x" });
    expect(successOf(operation("health", own))?.example).toEqual({ up: true });
    expect(successOf(operation("placeOrder"))?.example).toEqual({ pet: 0, note: "string" });
  });

  it("read a JSON example written as text, where the body is no text", () => {
    expect(body({ schema: { type: "object" }, example: text })?.example).toEqual({ q: 1 });
    expect(body({ schema: { type: "object" }, example: "{q" })?.example).toBe("{q");
    expect(body({ schema: { type: "integer" }, example: "3" })?.example).toBe("3");
    expect(body({ schema: { type: "string" }, example: text })?.example).toBe(text);
    const list = { type: "array", items: { type: "string" } };
    expect(body({ schema: list, example: '["a"]' })?.example).toEqual(["a"]);
    expect(body({ schema: { oneOf: [list, { type: "string" }] }, example: "[1]" })?.example).toBe(
      "[1]",
    );
    // Any JSON: a body all the same, of which an object is shown.
    expect(body({ schema: {} })).toMatchObject({ type: "any", example: {} });
    expect(body({})).toMatchObject({ type: "any", example: {} });
  });

  it("keep null as the example it is, of the document and of the host", () => {
    const shown = (one: ReturnType<typeof readWith>) => [
      one?.body?.example,
      one?.responses[0]?.example,
    ];
    expect(shown(readWith(null))).toEqual([null, null]);
    expect(shown(readWith(undefined))).toEqual(["x", "x"]);
    expect(shown(readWith("y", { x: { body: null, response: null } }))).toEqual([null, null]);
  });

  it("write the default of a parameter only where the call must have it", () => {
    expect(page(true)).toEqual({ page: "page=2" });
    expect(page(false)).toEqual({});
  });

  it("leave out what an extension says among the answers, and JSON nothing is said of", () => {
    const [found] = readOpenApi({
      paths: {
        "/x": {
          get: {
            responses: { "x-note": {}, "200": { content: { "application/json": { schema: {} } } } },
          },
        },
      },
    }).operations;
    expect(found?.responses).toMatchObject([
      { status: "200", type: undefined, example: undefined },
    ]);
  });

  it("find the success and the refusal among the answers", () => {
    expect(successOf(operation("getPet"))?.status).toBe("200");
    expect(successOf(operation("getPet"))?.fields.map(({ name }) => name)).not.toContain("pin");
    expect(refusalOf(operation("getPet"))).toMatchObject({ status: "default", type: "Error" });
    expect(successOf(operation("addPhoto"))).toBeUndefined();
    expect(refusalOf(operation("addPhoto"))).toBeUndefined();
    expect(successOf(operation("hasPet"))).toMatchObject({ type: undefined, example: undefined });
  });

  it("read a document with nothing in it", () => {
    for (const empty of [{}, null, "text", { paths: { "/x": { summary: "No method" } } }]) {
      const read = readOpenApi(empty);
      expect([read.operations, read.groups, read.serverUrl]).toEqual([[], [], undefined]);
    }
    const [bare] = readOpenApi({ paths: { "/api/x": { get: {} } } }).operations;
    expect(bare).toMatchObject({ id: "get/api/x", summary: "get/api/x", group: "Other" });
    expect(bare).toMatchObject({ slug: "get-api-x", responses: [], isPublic: true });
  });
});

describe("the address of an operation", () => {
  it.each([
    ["postKeys", "post-keys"],
    ["patchBackendsIdVerify", "patch-backends-id-verify"],
    ["get/pets/{petId}", "get-pets-pet-id"],
    ["pets.list_all", "pets-list-all"],
    ["列出宠物", "列出宠物"],
  ])("writes %s as %s", (id, slug) => {
    expect(slugOf(id)).toBe(slug);
  });

  it("is no other operation's, whatever the ids", () => {
    const paths = Object.fromEntries(
      ["a_b", "a-b", "a.b", "a-b-2", "!"].map((operationId) => [
        `/${operationId}`,
        { get: { operationId } },
      ]),
    );
    const slugs = readOpenApi({ paths }).operations.map(({ slug }) => slug);
    expect(slugs).toEqual(["a-b", "a-b-2", "a-b-3", "a-b-2-2", "operation"]);
  });

  it("finds it, with or without slashes", () => {
    expect(reference.operationBySlug("get-pet")?.id).toBe("getPet");
    expect(reference.operationBySlug("/get-pet/")?.id).toBe("getPet");
    expect(reference.operationBySlug("nope")).toBeUndefined();
  });

  it("knows the operation before and after it, in the order of the sidebar", () => {
    const around = (id: string) => {
      const { previous, next } = reference.neighbours(operation(id));
      return [previous?.id, next?.id];
    };
    expect(around("getPet")).toEqual([undefined, "savePet"]);
    expect(around("listOrders")).toEqual(["addPhoto", "placeOrder"]);
    expect(around("health")).toEqual(["placeOrder", undefined]);
    // An operation without an id is called by its method and path, which another may have as its id.
    const alike = readOpenApi({
      paths: { "/x": { get: {} }, "/y": { get: { operationId: "get/x" } } },
    });
    expect(alike.operations.map((one) => alike.neighbours(one).previous?.path)).toEqual([
      undefined,
      "/x",
    ]);
    expect(reference.neighbours({ ...operation("health"), slug: "gone" })).toEqual({
      previous: undefined,
      next: undefined,
    });
  });
});

describe("the address of the server", () => {
  it.each([
    [
      [{ url: "https://{r}.x.example/{v}/", variables: { r: { default: "eu" } } }],
      "https://eu.x.example/<v>",
    ],
    [[{ url: "/v1" }], undefined],
    [[{}], undefined],
    [[], undefined],
  ])("of %j is %s", (servers, url) => {
    expect(readOpenApi({ servers }).serverUrl).toBe(url);
  });
});

describe("the time a document takes", () => {
  const long = 200_000;
  it.each([
    [
      "an address of braces",
      () => readOpenApi({ servers: [{ url: "{{|".repeat(long) }] }).serverUrl,
    ],
    [
      "an address of slashes",
      () => readOpenApi({ servers: [{ url: `https://${"/".repeat(long)}x` }] }).serverUrl,
    ],
    ["a page's address of slashes", () => reference.operationBySlug(`x${"/".repeat(long)}x`)],
    [
      "a path of braces",
      () => {
        const read = readOpenApi({
          paths: { [`/${"{{|".repeat(long)}`]: { get: { operationId: "x" } } },
        });
        return createRequests(read).samplesOf(operation("x", read));
      },
    ],
  ])("does not grow with the square of %s", (_name, work) => {
    const start = performance.now();
    work();
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
