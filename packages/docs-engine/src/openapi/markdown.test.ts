import { describe, expect, it } from "vitest";
import { engineTranslator } from "../i18n/context";
import type { ReferenceHost } from "./host";
import { accessText, operationMarkdown } from "./markdown";
import { PETSTORE } from "./petstore.testing";
import { readOpenApi, type Operation } from "./reference";
import { createRequests, type RequestHeader, type RequestOptions } from "./requests";

const en = engineTranslator("en");
const zh = engineTranslator("zh-CN");

/** A host that gives no more than it must. */
const hostOf = (document: unknown, options: RequestOptions = {}): ReferenceHost => {
  const reference = readOpenApi(document);
  return {
    reference,
    requests: createRequests(reference, options),
    hrefOf: ({ slug }) => `/api/${slug}`,
  };
};
const host = hostOf(PETSTORE);
const operation = (id: string, { reference } = host): Operation => {
  const found = reference.operations.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};

const saidWith = (...value: RequestHeader[1]) => {
  const { requests } = hostOf(PETSTORE, {
    auth: { token: { in: "header", name: "X-Token", value } },
  });
  return accessText(requests, operation("getPet"), en);
};

const headings = (id: string) =>
  operationMarkdown(host, operation(id), en)
    .split("\n")
    .filter((line) => line.startsWith("#"));

/** A document of one GET, `get`, with what `more` adds to it. */
const one = (more: object, components: object = {}) => ({
  paths: { "/x": { get: { operationId: "get", summary: "Get it", ...more } } },
  components,
});

const body = (name: string) => ({
  content: {
    "application/json": {
      schema: { title: name, type: "object", properties: { [name]: { type: "string" } } },
    },
  },
});

const textWith = (responses: object) => {
  const made = hostOf(one({ responses }));
  return operationMarkdown(made, operation("get", made), en);
};

describe("an operation as Markdown", () => {
  it("has a section for each part the operation has, and none for the others", () => {
    expect(headings("getPet")).toEqual([
      "# One pet",
      "## Path parameters",
      "## Header parameters",
      "## Responses",
      "## Fields of the answer (200)",
      "## Body of a refusal (Error)",
      "## Example request",
      "## Example response (200)",
    ]);
    expect(headings("health")).toEqual([
      "# health",
      "## Responses",
      "## Example request",
      "## Example response (200)",
    ]);
  });

  it("writes the fields with their facts, their values and their own fields", () => {
    const text = operationMarkdown(host, operation("getPet"), en);
    expect(text).toContain("- `petId` (integer, required): The pet's number.\n");
    expect(text).toContain("- `X-Trace` (string, required)\n");
    expect(text).toMatch(/- `kind` \(string\): One of: `cat`, `dog`\.\n/);
    expect(operationMarkdown(host, operation("getPet"), zh)).toMatch(
      /- `kind`（string）：可取值：`cat`、`dog`。\n/,
    );
  });

  it("says the title once where it is the summary too", () => {
    expect(operationMarkdown(host, operation("listOrders"), en)).toMatch(
      /^# List the orders\n\n`GET \/orders`\n/,
    );
  });

  it("says what is deprecated, and what type a body has that is not JSON", () => {
    expect(operationMarkdown(host, operation("savePet"), en)).toContain("\n\nDeprecated: ");
    expect(operationMarkdown(host, operation("getPet"), en)).not.toContain("Deprecated");
    const photo = operationMarkdown(host, operation("addPhoto"), en);
    expect(photo).toContain("## Request body\n\nBody of type `multipart/form-data`.\n");
    expect(photo).not.toContain("Example request");
  });

  it("keeps the document's description whole, and a field's or an answer's on its line", () => {
    const document = one({
      description: "First.\n\n- a\n- b\n",
      parameters: [{ name: "q", in: "query", description: "One\n\n  two", schema: {} }],
      responses: { "200": { description: "Fine\nindeed" }, "404": { description: "" } },
    });
    const made = hostOf(document);
    const text = operationMarkdown(made, operation("get", made), en);
    expect(text).toContain("\n\nFirst.\n\n- a\n- b\n\n");
    expect(text).toContain("- `q` (any): One two\n");
    expect(text).toContain("- `200`: Fine indeed\n- `404`\n");
  });

  it("lists each body of a refusal once, with its statuses, and every other answer's fields", () => {
    const several = textWith({
      "200": body("done"),
      "202": body("later"),
      "301": body("moved"),
      "403": body("basic"),
      "404": body("basic"),
      "422": body("invalid"),
      default: body("other"),
    });
    expect(
      [...several.matchAll(/^## (.*?\)).*\n\n- `(\w+)`/gm)].map(([, ...found]) => found),
    ).toEqual([
      ["Fields of the answer (200)", "done"],
      ["Fields of the answer (202)", "later"],
      ["Fields of the answer (301)", "moved"],
      ["Body of a refusal (403, 404)", "basic"],
      ["Body of a refusal (422)", "invalid"],
      ["Body of a refusal (default)", "other"],
    ]);
    // Alone, or beside refusals only, the default is the answer itself.
    for (const others of [{}, { "400": { description: "No" } }]) {
      const alone = textWith({ ...others, default: body("done") });
      expect(alone).toContain("## Fields of the answer (default)\n\n- `done`");
      expect(alone).toContain("## Example response (default)");
      expect(alone).not.toContain("refusal");
    }
  });

  it("leaves the statuses out only where every refusal has the body", () => {
    const titleWith = (responses: object) =>
      /^## (Body of .*)$/m.exec(textWith({ "200": body("done"), ...responses }))?.[1];
    const empty = { content: { "application/json": { schema: { type: "object" } } } };
    expect(titleWith({ "400": body("no"), "401": body("no") })).toBe("Body of a refusal (object)");
    expect(titleWith({ "400": body("no"), "401": empty })).toBe("Body of a refusal (400) (object)");
  });

  it("says a description that is the summary once", () => {
    const made = hostOf(one({ description: "Get it\n" }));
    expect(operationMarkdown(made, operation("get", made), en).match(/Get it/g)).toHaveLength(1);
  });

  it("fences code that holds a fence in a longer one", () => {
    const example = "````js\n1\n````";
    const document = one({
      responses: { "200": { description: "", content: { "application/json": { example } } } },
    });
    const made = hostOf(document);
    expect(operationMarkdown(made, operation("get", made), en)).toContain(
      `\`\`\`\`\`json\n${JSON.stringify(example)}\n\`\`\`\`\`\n`,
    );
  });

  it("says it all in the words of the host", () => {
    const text = operationMarkdown(
      {
        ...host,
        textOf: () => ({ title: "T", summary: "S" }),
        describe: (said) => said.toUpperCase(),
        accessOf: ({ id }, t) => `${t.locale} ${id}`,
      },
      operation("getPet"),
      en,
    );
    expect(text).toMatch(/^# T\n\nS\n\n`GET \/pets\/\{petId\}`\n\nen getPet\n/);
    expect(text).toContain("THE PET'S NUMBER.");
    expect(text).toContain("- `200`: THE PET (Pet)");
  });
});

describe("what a call must send", () => {
  it.each([
    ["health", "No key or sign-in needed."],
    ["getPet", "Send your access token in the header `Authorization`, after the word `Bearer`."],
    ["listOrders", "Send your API key in the query parameter `api_key`."],
    [
      "placeOrder",
      "Send your API key in the header `X-Api-Key`. Send the cookie `sid`, which holds your API key or your session.",
    ],
    ["hasPet", "Send your user name and password with HTTP basic authentication."],
  ])("is said for %s", (id, said) => {
    expect(accessText(host.requests, operation(id), en)).toBe(said);
  });

  it("is left unsaid where the document does not say, and said where it says that nothing is", () => {
    const saidOf = (more: object) => {
      const made = hostOf(one(more));
      return accessText(made.requests, operation("get", made), en);
    };
    expect(saidOf({})).toBe("");
    expect(saidOf({ security: [] })).toBe("No key or sign-in needed.");
    const made = hostOf(one({}));
    expect(operationMarkdown(made, operation("get", made), en)).not.toContain("sign-in");
  });

  it("names a scheme the examples cannot write", () => {
    const made = hostOf(
      one({ security: [{ badge: [] }] }, { securitySchemes: { badge: { type: "mutualTLS" } } }),
    );
    expect(accessText(made.requests, operation("get", made), en)).toContain("`badge`");
  });

  it("follows the host where it says how a scheme is written", () => {
    const { requests, reference } = hostOf(PETSTORE, {
      auth: { token: { in: "header", name: "X-Token", value: ["Key ", { env: "KEY" }] } },
    });
    const said = accessText(requests, operation("getPet", { ...host, reference }), en);
    expect(said).toBe("Send your access token in the header `X-Token`, after the word `Key`.");
  });

  it("reads all that a host puts before the key", () => {
    expect(saidWith("Be", "arer ", { env: "KEY" })).toContain("after the word `Bearer`");
    for (const value of [[{ env: "KEY" }], ["", { env: "KEY" }]]) {
      expect(saidWith(...value)).toBe("Send your API key in the header `X-Token`.");
    }
  });

  it.each([
    ["https://a.example", "Send the cookie `__Secure-sid`, which holds"],
    ["http://a.example", "Send the cookie `sid`, which holds"],
    [{ env: "URL" }, "On an `https://` address its name is `__Secure-sid`."],
  ])("names the cookie that a call to %j sends", (base, said) => {
    const sid = { in: "cookie", name: "sid", value: { env: "SID" }, securePrefix: "__Secure-" };
    const made = hostOf(
      one(
        { security: [{ sid: [] }] },
        { securitySchemes: { sid: { type: "apiKey", in: "cookie", name: "sid" } } },
      ),
      { base, auth: { sid: { ...sid, in: "cookie" } } },
    );
    expect(accessText(made.requests, operation("get", made), en)).toContain(said);
  });

  it("joins the sentences as Chinese does", () => {
    expect(accessText(host.requests, operation("placeOrder"), zh)).not.toMatch(/。\s/);
  });
});

describe("the variables the examples read", () => {
  it.each(["health", "getPet", "listOrders", "placeOrder", "hasPet"])(
    "are all those of the examples of %s, and no others",
    (id) => {
      for (const base of [undefined, { env: "PETS_URL" }]) {
        const { requests } = hostOf(PETSTORE, base === undefined ? {} : { base });
        const code = requests
          .samplesOf(operation(id))
          .filter(({ language }) => language === "js")
          .map((sample) => sample.code)
          .join("\n");
        const read = [...code.matchAll(/process\.env\.(\w+)/g)].map(([, name = ""]) => name);
        expect(new Set(requests.variablesOf(operation(id)))).toEqual(new Set(read));
      }
    },
  );

  it("are none for a public operation at a known address", () => {
    expect(host.requests.variablesOf(operation("health"))).toEqual([]);
  });
});
