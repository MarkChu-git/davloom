import { openApiDocument } from "@davloom/schema";

// Writes the management API's OpenAPI document where the site reads it, so the API reference is
// prerendered from the same schemas the server answers with and the site's own code needs no
// Effect. The build writes it again each time, so the committed copy cannot go stale in a deploy.
const file = new URL("../src/api/openapi.json", import.meta.url);
await Bun.write(file, `${JSON.stringify(openApiDocument("dev"), null, 2)}\n`);
console.log("[ok] src/api/openapi.json");
