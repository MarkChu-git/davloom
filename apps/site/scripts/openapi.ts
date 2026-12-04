import { openApiDocument } from "@davloom/schema";

// Writes the management API's OpenAPI document where the site reads it, so the API reference is
// prerendered from the same schemas the server answers with and the site's own code needs no
// Effect. `--check` fails when the file differs, as `astryx theme build --check` does for the theme.
const file = new URL("../src/api/openapi.json", import.meta.url);
const text = `${JSON.stringify(openApiDocument("dev"), null, 2)}\n`;

if (process.argv.includes("--check")) {
  const current = await Bun.file(file).text();
  if (current !== text) {
    console.error(
      "src/api/openapi.json is out of date. Run: bun run --filter @davloom/site build:api",
    );
    process.exit(1);
  }
} else {
  await Bun.write(file, text);
  console.log("[ok] src/api/openapi.json");
}
