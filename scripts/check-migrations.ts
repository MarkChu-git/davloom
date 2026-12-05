// Fails when a D1 migration holds a destructive statement without its "-- destructive: approved"
// line. Runs in `bun run check` and in the Deploy workflow before the migrations are applied.
import { join } from "node:path";
import { Glob } from "bun";
import { findUnapproved } from "./lib/migration-guard";

const DIR = "packages/database/drizzle";

const files: Record<string, string> = {};
for await (const name of new Glob("*.sql").scan(DIR)) {
  files[join(DIR, name)] = await Bun.file(join(DIR, name)).text();
}

const violations = findUnapproved(files);
for (const violation of violations) {
  console.error(`::error::${violation}`);
}
if (violations.length > 0) {
  process.exit(1);
}
console.log(`${Object.keys(files).length} migrations hold no unapproved destructive statement`);
