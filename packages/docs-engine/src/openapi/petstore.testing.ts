// An OpenAPI document of no real service, for the tests: every way of being allowed in, both
// ways OpenAPI 3.0 and 3.1 write a type, shared parameters and answers, and a body that is not
// JSON. A host of the engine needs nothing more than such a document.

export const PETSTORE = {
  openapi: "3.1.0",
  info: { title: "Pets", version: "1" },
  servers: [
    {
      url: "https://{region}.pets.example/v1/",
      variables: { region: { default: "eu" } },
    },
  ],
  tags: [{ name: "Pets" }, { name: "Orders" }],
  security: [{ token: [] }],
  paths: {
    "/orders": {
      get: {
        operationId: "listOrders",
        tags: ["Orders"],
        summary: "List the orders",
        security: [{ keyInQuery: [] }],
        parameters: [
          { name: "status", in: "query", required: true, schema: { type: "string" } },
          { name: "page size", in: "query", schema: { type: "integer" }, example: 20 },
          { name: "after", in: "query", schema: { type: "string" } },
        ],
        responses: { "200": { description: "The orders" } },
      },
      post: {
        operationId: "placeOrder",
        tags: ["Orders"],
        summary: "Place an order",
        security: [{ keyInHeader: [], cookie: [] }],
        requestBody: {
          content: {
            "application/vnd.pets+json": {
              schema: { $ref: "#/components/schemas/Order" },
              examples: { one: { $ref: "#/components/examples/order" } },
            },
          },
        },
        responses: { "201": { $ref: "#/components/responses/Order" } },
      },
    },
    "/pets/{petId}": {
      parameters: [
        { $ref: "#/components/parameters/petId" },
        { name: "X-Trace", in: "header", required: true, schema: { type: "string" } },
        { name: "X-Optional", in: "header", schema: { type: "string" } },
        { name: "Accept", in: "header", required: true, schema: { type: "string" } },
      ],
      get: {
        operationId: "getPet",
        tags: ["Pets"],
        summary: "One pet",
        responses: {
          "200": {
            description: "The pet",
            content: { "application/json": { schema: { $ref: "#/components/schemas/Pet" } } },
          },
          default: {
            description: "A refusal",
            content: {
              "application/json; charset=utf-8": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
      head: {
        operationId: "hasPet",
        tags: ["Pets"],
        security: [{ basic: [] }, { token: [] }],
        responses: { "204": { description: "It is there" } },
      },
      put: {
        operationId: "savePet",
        tags: ["Pets"],
        summary: "Save a pet",
        deprecated: true,
        parameters: [{ name: "petId", in: "path", required: true, schema: { type: "string" } }],
        requestBody: {
          content: { "application/json": { schema: { $ref: "#/components/schemas/Pet" } } },
        },
        responses: {},
      },
    },
    "/pets/{petId}/photo": {
      post: {
        operationId: "addPhoto",
        tags: ["Pets"],
        requestBody: { content: { "multipart/form-data": { schema: { type: "object" } } } },
        responses: {},
      },
    },
    "/health": {
      get: {
        operationId: "health",
        security: [{}, { token: [] }],
        responses: {
          "200": {
            description: "Up",
            content: { "application/json": { example: { up: true } } },
          },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      token: { type: "http", scheme: "bearer" },
      basic: { type: "http", scheme: "Basic" },
      keyInHeader: { type: "apiKey", in: "header", name: "X-Api-Key" },
      keyInQuery: { type: "apiKey", in: "query", name: "api_key" },
      cookie: { type: "apiKey", in: "cookie", name: "sid" },
      certificate: { type: "mutualTLS" },
    },
    parameters: {
      petId: {
        name: "petId",
        in: "path",
        required: true,
        description: "The pet's number.",
        schema: { type: "integer", examples: [7] },
      },
    },
    examples: { order: { value: { pet: 7, note: "it's `fast` & $cheap" } } },
    responses: {
      Order: {
        description: "The order",
        content: { "application/json": { schema: { $ref: "#/components/schemas/Order" } } },
      },
    },
    schemas: {
      Animal: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", description: "What it is called.", example: "Rex" },
          born: { type: "string", format: "date", nullable: true },
        },
      },
      Pet: {
        description: "An animal at the store.",
        allOf: [
          { $ref: "#/components/schemas/Animal" },
          {
            type: "object",
            required: ["id"],
            properties: {
              id: { type: "integer", readOnly: true, minimum: 1 },
              pin: { type: "string", writeOnly: true },
              kind: { oneOf: [{ const: "cat" }, { const: "dog" }] },
              weight: { type: ["number", "null"] },
              parent: { $ref: "#/components/schemas/Pet" },
            },
          },
        ],
      },
      Order: {
        type: "object",
        properties: { pet: { type: "integer" }, note: { type: "string" } },
      },
      Error: {
        type: "object",
        required: ["code"],
        properties: { code: { type: "string" } },
      },
    },
  },
} as const;
