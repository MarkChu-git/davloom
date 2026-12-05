import { describe, expect, it } from "vitest";
import { destructiveStatements, findUnapproved } from "./migration-guard";

describe("destructiveStatements", () => {
  it.each([
    ["DROP TABLE `users`;", ["DROP TABLE"]],
    ["drop table if exists users;", ["DROP TABLE"]],
    ["ALTER TABLE `a` DROP COLUMN `b`;", ["DROP COLUMN"]],
    ["ALTER TABLE a\n  DROP b;", ["ALTER ... DROP"]],
    ["ALTER TABLE a RENAME TO b;", ["RENAME"]],
    ["ALTER TABLE a RENAME COLUMN x TO y;", ["RENAME"]],
    ["DELETE FROM `rate_limit`;", ["DELETE FROM"]],
    ["delete\n from t where id = 1;", ["DELETE FROM"]],
    ["DROP TABLE a;\nDELETE FROM b;", ["DROP TABLE", "DELETE FROM"]],
    // Additive statements and look-alikes pass.
    ["CREATE TABLE `a` (`id` text PRIMARY KEY NOT NULL);", []],
    ["ALTER TABLE `a` ADD `b` text;", []],
    ["CREATE INDEX `i` ON `a` (`b`);", []],
    ["DROP INDEX `i`;", []],
    ["INSERT INTO a VALUES ('DROP TABLE x');", []],
    ["-- DROP TABLE a;\nSELECT 1;", []],
    ["/* DELETE FROM a */ SELECT 1;", []],
    ["CREATE TABLE `rename` (`delete` text, `dropped` text);", []],
    ["CREATE TABLE a (b text DEFAULT 'x' /* ALTER TABLE a DROP b */);", []],
  ])("%j", (sql, expected) => {
    expect(destructiveStatements(sql)).toEqual(expected);
  });
});

describe("findUnapproved", () => {
  const marker = "-- destructive: approved";

  it("names a destructive file without the marker", () => {
    expect(findUnapproved({ "0009_x.sql": "DROP TABLE a;" })).toEqual([
      expect.stringContaining("0009_x.sql"),
    ]);
  });

  it.each([
    `${marker}\nDROP TABLE a;`,
    `DROP TABLE a;\n${marker}`,
    `  ${marker}  \r\nDROP TABLE a;`,
  ])("accepts the marker line in %j", (sql) => {
    expect(findUnapproved({ "0009_x.sql": sql })).toEqual([]);
  });

  it.each([
    "-- destructive: approved by nobody\nDROP TABLE a;",
    "-- not destructive: approved\nDROP TABLE a;",
    "SELECT 1; -- destructive: approved\nDROP TABLE a;",
    "/* destructive: approved */\nDROP TABLE a;",
    "-- Destructive: Approved\nDROP TABLE a;",
  ])("rejects the near-marker %j", (sql) => {
    expect(findUnapproved({ "0009_x.sql": sql })).toHaveLength(1);
  });

  it("passes additive files and reports each unapproved file", () => {
    expect(
      findUnapproved({
        "0001_a.sql": "CREATE TABLE a (id text);",
        "0002_b.sql": "ALTER TABLE a RENAME TO c;",
        "0003_c.sql": `${marker}\nDELETE FROM a;`,
        "0004_d.sql": "ALTER TABLE a DROP COLUMN x;",
      }),
    ).toEqual([expect.stringContaining("0002_b.sql"), expect.stringContaining("0004_d.sql")]);
  });
});
