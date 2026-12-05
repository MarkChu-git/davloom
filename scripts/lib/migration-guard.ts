// Guards the D1 migrations against statements that break the Worker that is still live while the
// migrations run: Deploy applies them before `wrangler deploy`, so the old code meets the new
// schema (formal/delivery, finding D1). A migration may be destructive only when its file says so.
const MARKER = /^[ \t]*-- destructive: approved[ \t]*\r?$/m;

const PATTERNS: [name: string, pattern: RegExp][] = [
  ["DROP TABLE", /\bdrop\s+table\b/i],
  ["DROP COLUMN", /\bdrop\s+column\b/i],
  ["ALTER ... DROP", /\balter\s+table\b[^;]*?\bdrop\b/i],
  ["DELETE FROM", /\bdelete\s+from\b/i],
  ["RENAME", /\brename\b/i],
];

// Comments and quoted text are not statements: a string that says DROP TABLE, or a column named
// `rename`, is no reason to stop a deployment.
const strip = (sql: string): string =>
  sql
    .replaceAll(/\/\*[\s\S]*?\*\//g, " ")
    .replaceAll(/--[^\n]*/g, " ")
    .replaceAll(/'(?:[^']|'')*'|`[^`]*`|"[^"]*"/g, " ");

// The kinds of destructive statement that `sql` holds, once each, in the order of PATTERNS.
export const destructiveStatements = (sql: string): string[] => {
  const code = strip(sql);
  const found = PATTERNS.filter(([, pattern]) => pattern.test(code)).map(([name]) => name);
  // ALTER TABLE ... DROP COLUMN is one statement, so it is reported as DROP COLUMN alone.
  return found.includes("DROP COLUMN") ? found.filter((name) => name !== "ALTER ... DROP") : found;
};

// One message for each file (name -> text) that has a destructive statement and no marker line.
export const findUnapproved = (files: Record<string, string>): string[] =>
  Object.entries(files)
    .filter(([, sql]) => !MARKER.test(sql))
    .flatMap(([name, sql]) => {
      const kinds = destructiveStatements(sql);
      return kinds.length === 0
        ? []
        : [
            `${name}: ${kinds.join(", ")} without a "-- destructive: approved" line. Old code runs on the new schema while the migration deploys; split it into expand and contract steps, or add the line once the live Worker no longer needs what it removes.`,
          ];
    });
