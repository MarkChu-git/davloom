import { describe, expect, it } from "vitest";
import { hrefOf, parseDavPath, parseDestination } from "./paths";

const BASE = "/dav";
const REQUEST = new URL("https://dav.example/dav/source");

describe("parseDavPath", () => {
  it.each([
    ["/dav", []],
    ["/dav/", []],
    ["/dav/a", ["a"]],
    ["/dav/a/b/", ["a", "b"]],
    ["/dav//a", ["a"]],
    // Percent-encoded UTF-8 (RFC 3986 §2.1, §2.5).
    ["/dav/%E4%B8%AD%E6%96%87", ["中文"]],
    ["/dav/a%20b", ["a b"]],
    ["/dav/100%25", ["100%"]],
  ])("%s is %j", (pathname, path) => {
    expect(parseDavPath(pathname, BASE)).toEqual(path);
  });

  it.each([
    ["outside the base path", "/other/a"],
    ["a prefix of a longer segment", "/davx/a"],
    ["an encoded slash in a name", "/dav/a%2Fb"],
    ["a NUL", "/dav/%00"],
    ["invalid UTF-8", "/dav/%FF"],
    ["a broken escape", "/dav/%E4%B8"],
  ])("is null for %s", (_, pathname) => {
    expect(parseDavPath(pathname, BASE)).toBeNull();
  });
});

describe("hrefOf", () => {
  it.each([
    [[], true, "/dav/"],
    [[], false, "/dav/"],
    [["a"], false, "/dav/a"],
    [["a"], true, "/dav/a/"],
    [["a", "b c"], false, "/dav/a/b%20c"],
    [["中"], false, "/dav/%E4%B8%AD"],
    [["q?x#y"], false, "/dav/q%3Fx%23y"],
  ])("hrefOf(%j, collection %s) is %s", (path, collection, href) => {
    expect(hrefOf(BASE, path, collection)).toBe(href);
  });

  it.each([["a"], ["a b", "中"], ["100%", "q?x#y"]])(
    "parses back to the same path: %j",
    (...path) => {
      expect(parseDavPath(hrefOf(BASE, path, false), BASE)).toEqual(path);
    },
  );
});

// formal/fstar/webdav-headers/PercentPath.fst proves these for every list of scalar values; here
// the same statements run against the real URL parser, decodeURIComponent and encodeURIComponent
// at the boundaries F* reasons about (UTF-8 length classes, surrogates, the unreserved set).
describe("parseDavPath and hrefOf against the URL parser", () => {
  const boundaries = [
    ...Array.from({ length: 128 }, (_, c) => c),
    0x7f,
    0x80,
    0x7ff,
    0x800,
    0xd7ff,
    0xe000,
    0xfffd,
    0xffff,
    0x10000,
    0x1f600,
    0x10ffff,
  ].filter((c) => c !== 0 && c !== 0x2f);
  const names = boundaries
    .map((c) => String.fromCodePoint(c))
    .filter((name) => name !== "." && name !== "..");
  const through = (path: readonly string[]) => {
    const url = new URL(hrefOf(BASE, path, false), "https://dav.example");
    return parseDavPath(url.pathname, BASE);
  };

  it("reads back every name hrefOf wrote, through new URL", () => {
    for (const name of [...names, "...", "a.", ".a", "%2e", "%2e%2e", "a%2fb", "\\", "a\\..\\b"])
      expect(through([name]), JSON.stringify(name)).toEqual([name]);
    expect(through(names)).toEqual(names);
  });

  it.each([
    ["an overlong dot", "/dav/%C0%AE"],
    ["an overlong dot in three bytes", "/dav/%E0%80%AE"],
    ["an overlong slash", "/dav/a%C0%AFb"],
    ["a surrogate", "/dav/%ED%A0%80"],
    ["a code point above U+10FFFF", "/dav/%F4%90%80%80"],
    ["a lead byte above 0xF7", "/dav/%F8%80%80%80%80"],
    ["a continuation byte alone", "/dav/%80"],
    ["a literal inside a sequence", "/dav/%C3a"],
  ])("refuses %s", (_, pathname) => {
    expect(parseDavPath(pathname, BASE)).toBeNull();
  });

  // The URL parser removes `.` and `..` in all their escaped spellings before a name is read, and
  // a name is never `.` or `..` (the F* lemma dot_agreement says the two definitions coincide).
  it.each([
    ["/dav/a/%2e%2e/b", ["b"]],
    ["/dav/a/.%2E/b", ["b"]],
    ["/dav/a/%2e./b", ["b"]],
    ["/dav/a/%2E/b", ["a", "b"]],
    ["/dav/a\\..\\b", ["b"]],
    ["/dav/%2e%2e/%2e%2e/x", null],
  ])("%s is %j", (pathname, path) => {
    const url = new URL(pathname, "https://dav.example");
    expect(parseDavPath(url.pathname, BASE)).toEqual(path);
  });
});

describe("parseDestination (RFC 4918 §10.3)", () => {
  it.each([
    ["an absolute URI", "https://dav.example/dav/a/b", { kind: "path", path: ["a", "b"] }],
    ["an absolute path", "/dav/a", { kind: "path", path: ["a"] }],
    ["the base path itself", "https://dav.example/dav", { kind: "path", path: [] }],
    ["an encoded name", "/dav/a%20b", { kind: "path", path: ["a b"] }],
    ["another host", "https://other.example/dav/a", { kind: "foreign" }],
    ["another port", "https://dav.example:8443/dav/a", { kind: "foreign" }],
    ["a path outside the base path", "https://dav.example/other/a", { kind: "foreign" }],
    ["a longer first segment", "/davx/a", { kind: "foreign" }],
    ["an invalid name", "/dav/a%2Fb", { kind: "invalid" }],
    ["a URL that does not parse", "https://[", { kind: "invalid" }],
  ])("reads %s", (_, header, destination) => {
    expect(parseDestination(header, REQUEST, BASE)).toEqual(destination);
  });

  it("is null when the header is absent", () => {
    expect(parseDestination(null, REQUEST, BASE)).toBeNull();
  });
});
