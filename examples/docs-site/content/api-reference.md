# An API reference

The engine reads an [OpenAPI](https://www.openapis.org) document, version 3.0 or 3.1, and makes a page
for each operation, such as [Add a pet](/api/add-pet): what to send, what comes back, who may call it,
and an example request in curl, JavaScript, Python and Go.

## Use your own document

Replace `src/openapi.json` with yours. The sidebar, the pages, the sitemap and the build follow it. A
document that is split over several files has to be joined into one first, because the engine does not
follow a `$ref` to another file.

## What the document should say

The pages are as good as the document. What helps a reader most:

| In the document       | On the page                                                                        |
| --------------------- | ---------------------------------------------------------------------------------- |
| `summary`             | The title of the operation.                                                        |
| `description`         | The text of the operation, a parameter, a field or an answer, in Markdown.         |
| `tags`                | The group in the sidebar, in the order of the document's own `tags`.               |
| `servers`             | The address in the example requests. Without one they read `API_URL`.              |
| `security`            | Who may call the operation. Write `[]` for one that is open to everyone.           |
| `example`, `examples` | The values in the example requests and answers. Without them the engine makes one. |

A page has no example request where the body is not JSON, such as an upload of a file.

The key, token or password that `security` asks for is not written in an example. The examples read it
from a variable of the environment, such as `API_TOKEN`, and the page says which.

:::warning
The engine shows every `example`, `default` and `enum` of the document as it is. Never put a real key
in one.
:::

## Names and examples of your own

What the document does not say can be said in `src/site.ts`, by the `operationId`:

```ts title="src/site.ts"
export const reference = readOpenApi(document, {
  titles: { listPets: "All pets" },
  groupOrder: ["Pets", "Owners"],
  examples: { addPet: { body: { name: "Rex", kind: "dog" } } },
});
```

To read the address from the environment in the examples, in place of the document's server, name the
variable:

```ts title="src/site.ts"
const requests = createRequests(reference, { base: { env: "PETS_URL" } });
```

## A site without an API

Replace the content of `src/openapi.json` with a document that has no operations:

```json title="src/openapi.json"
{ "openapi": "3.1.0", "info": { "title": "None", "version": "1" }, "paths": {} }
```

The sidebar then lists your pages alone.
