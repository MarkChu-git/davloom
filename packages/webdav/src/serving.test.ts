import { describe, expect, it } from "vitest";
import { setup } from "./test/harness";

// What a browser may do with a file the server hands out: it must not sniff a type of its own,
// and a type that can run script on this origin (HTML, SVG, any XML) is downloaded, never shown.

const ACTIVE = [
  "text/html",
  "text/html; charset=utf-8",
  "TEXT/HTML",
  " text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "IMAGE/SVG+XML; charset=utf-8",
  "text/xml",
  "application/xml",
  "application/xml; charset=utf-8",
  "application/atom+xml",
  "application/rss+xml",
  "application/vnd.example+xml",
  "application/mathml+xml;version=1",
];

const PASSIVE = [
  "text/plain",
  "text/css",
  "text/javascript",
  "application/json",
  "application/pdf",
  "application/octet-stream",
  "image/png",
  "image/svg",
  "text/htmlx",
  "text/xhtml",
  "application/xmlx",
  "application/x-xml",
  "application/xml-dtd",
  "application/json+xmlish",
  "video/mp4",
];

const store = async (contentType: string | null, name = "f") => {
  const w = setup();
  const put = await w.put(
    `/${name}`,
    "<script>alert(1)</script>",
    contentType === null ? undefined : { "content-type": contentType },
  );
  expect(put.status).toBe(201);
  return { w, etag: put.headers.get("etag") ?? "" };
};

describe("GET and HEAD of a file", () => {
  it.each(ACTIVE.flatMap((type) => [["GET", type] as const, ["HEAD", type] as const]))(
    "%s of a file stored as %j is a download",
    async (method, type) => {
      const { w } = await store(type);
      const response = await w.dav(method, "/f");
      expect(response.status).toBe(200);
      expect(response.headers.get("content-disposition")).toBe("attachment");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    },
  );

  it.each(PASSIVE.flatMap((type) => [["GET", type] as const, ["HEAD", type] as const]))(
    "%s of a file stored as %j is shown as it is",
    async (method, type) => {
      const { w } = await store(type);
      const response = await w.dav(method, "/f");
      expect(response.status).toBe(200);
      expect(response.headers.get("content-disposition")).toBeNull();
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    },
  );

  it.each([
    ["page.html", true],
    ["PAGE.HTM", true],
    ["image.svg", true],
    ["feed.xml", true],
    ["notes.txt", false],
    ["photo.png", false],
    ["data.json", false],
    ["blob", false],
  ])("a file named %s with no stored type is a download: %s", async (name, download) => {
    const { w } = await store(null, name);
    for (const method of ["GET", "HEAD"]) {
      const response = await w.dav(method, `/${name}`);
      expect(response.headers.get("content-disposition")).toBe(download ? "attachment" : null);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });

  it("a stored type decides over the name", async () => {
    const { w } = await store("text/plain", "page.html");
    const response = await w.dav("GET", "/page.html");
    expect(response.headers.get("content-disposition")).toBeNull();
  });

  it.each([
    ["a range", { range: "bytes=0-3" }, 206],
    ["an unsatisfiable range", { range: "bytes=9999-" }, 416],
    ["a matching If-None-Match", undefined, 304],
    ["a failing If-Match", { "if-match": '"nope"' }, 412],
  ])("every answer about the file has them: %s", async (_, headers, status) => {
    const { w, etag } = await store("text/html");
    const asked = headers ?? { "if-none-match": etag };
    for (const method of ["GET", "HEAD"]) {
      const response = await w.dav(method, "/f", { headers: asked });
      expect(response.status).toBe(status);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });

  it("a ranged answer of an active type is a download too", async () => {
    const { w } = await store("image/svg+xml");
    const response = await w.dav("GET", "/f", { headers: { range: "bytes=0-3" } });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-disposition")).toBe("attachment");
  });

  it("answers about what is not a file carry neither header", async () => {
    const w = setup();
    await w.mkcol("/d");
    for (const path of ["/d", "/missing"]) {
      const response = await w.dav("GET", path);
      expect(response.headers.get("content-disposition")).toBeNull();
    }
  });
});
