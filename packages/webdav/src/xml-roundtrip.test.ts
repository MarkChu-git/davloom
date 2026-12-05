import { describe, expect, it } from "vitest";
import { hrefOf, parseDavPath } from "./paths";
import { BASE, multistatus, propfindBody, setup, valueOf } from "./test/harness";
import { childElements, escapeText, parseClark, parseXml, clark, XML_NAMESPACE } from "./xml";

// What the multistatus says about names and dead properties must read back as what was stored: the
// models in formal/fstar/webdav-xml/ state the properties, and this table runs their boundaries
// against the code.

// XML 1.0 characters: tab, LF, CR, U+0020-U+D7FF, U+E000-U+FFFD, U+10000-U+10FFFF.
const U_FFFD = "\u{FFFD}";

describe("escapeText", () => {
  it.each([
    ["markup", "a<b>&c", "a&lt;b&gt;&amp;c"],
    ["a carriage return", "a\rb", "a&#13;b"],
    ["a line feed and a tab", "a\n\tb", "a\n\tb"],
    ["a control character", "a\u{1}b\u{B}c\u{1F}d", `a${U_FFFD}b${U_FFFD}c${U_FFFD}d`],
    ["U+FFFE and U+FFFF", "a\u{FFFE}b\u{FFFF}c", `a${U_FFFD}b${U_FFFD}c`],
    ["a lone high surrogate", "a\u{D800}b", `a${U_FFFD}b`],
    ["a lone low surrogate", "a\u{DC00}b", `a${U_FFFD}b`],
    ["a surrogate pair", "a\u{1F600}b", "a\u{1F600}b"],
    ["a low surrogate before a high one", "\u{DC00}\u{D800}", `${U_FFFD}${U_FFFD}`],
    ["DEL and U+FFFD", "\u{7F}\u{FFFD}", "\u{7F}\u{FFFD}"],
  ])("%s", (_label, text, escaped) => {
    expect(escapeText(text)).toBe(escaped);
    // Every text it writes is element content that a parser takes.
    expect(() => parseXml(`<a>${escapeText(text)}</a>`)).not.toThrow();
  });
});

describe("parseClark", () => {
  it.each([
    ["a plain name", "urn:y", "n"],
    ["no namespace", "", "n"],
    ["a closing brace in the namespace", "urn:a}b", "n"],
    ["braces in the namespace", "{urn:a}}b{", "n"],
  ])("%s", (_label, ns, local) => {
    expect(parseClark(clark(ns, local))).toEqual({ ns, local });
  });
});

// A folder lists every entry, whatever the entries are named: a name that XML 1.0 cannot hold
// shows as U+FFFD in its displayname, and its href, which is percent-encoded, still names it.
describe("PROPFIND of names that XML 1.0 cannot hold", () => {
  it.each([
    ["a control character", "a\u{1}b", `a${U_FFFD}b`],
    ["a vertical tab", "a\u{B}b", `a${U_FFFD}b`],
    ["a unit separator", "a\u{1F}b", `a${U_FFFD}b`],
    ["U+FFFE", "a\u{FFFE}b", `a${U_FFFD}b`],
    ["U+FFFF", "a\u{FFFF}b", `a${U_FFFD}b`],
    ["a carriage return", "a\rb", "a\rb"],
    ["a line feed", "a\nb", "a\nb"],
    ["a tab", "a\tb", "a\tb"],
    ["DEL", "a\u{7F}b", "a\u{7F}b"],
    ["a non-BMP character", "a\u{1F600}b", "a\u{1F600}b"],
  ])("%s", async (_label, name, displayname) => {
    const w = setup();
    await w.put("/ok.txt", "x");
    expect((await w.put(`/${encodeURIComponent(name)}`, "y")).status).toBe(201);
    for (const body of [undefined, propfindBody("<D:propname/>")]) {
      const response = await w.dav("PROPFIND", "/", { headers: { depth: "1" }, body });
      expect(response.status).toBe(207);
      const listed = multistatus(await response.text());
      expect(listed.map((entry) => entry.href).toSorted()).toEqual(
        [`${BASE}/`, `${BASE}/ok.txt`, hrefOf(BASE, [name], false)].toSorted(),
      );
    }
    const one = await w.dav("PROPFIND", `/${encodeURIComponent(name)}`, {
      headers: { depth: "0" },
    });
    const [entry] = multistatus(await one.text());
    expect(valueOf(entry, "displayname")).toBe(displayname);
    expect(parseDavPath(entry?.href ?? "", BASE)).toEqual([name]);
  });
});

// Every property the server stores comes back as the same infoset in an allprop answer, and is
// named in a propname answer, whatever it holds.
const DEAD_PROPERTIES: readonly (readonly [label: string, xml: string])[] = [
  ["text", '<y xmlns="urn:q">text</y>'],
  ["a carriage return and CR LF", '<y xmlns="urn:q">a&#13;b&#13;&#10;c&#13;</y>'],
  ["a carriage return in an attribute", '<y xmlns="urn:q" a="1&#13;2&#10;3&#9;4">t</y>'],
  ["markup characters", '<y xmlns="urn:q" a="&lt;&amp;&quot;">&lt;&amp;&gt;]]&gt;</y>'],
  ["a closing brace in the namespace", '<y xmlns="urn:a}b">1</y>'],
  ["braces around the namespace", '<y xmlns="{urn:a}">1</y>'],
  ["the XML namespace", "<xml:y>1</xml:y>"],
  ["the XML namespace with a child", '<xml:y><z xmlns="urn:q"/></xml:y>'],
  ["a child in the XML namespace", '<y xmlns="urn:q"><xml:z><w/></xml:z></y>'],
  ["an xml:lang attribute", '<y xmlns="urn:q" xml:lang="en">t</y>'],
  ["an attribute in a namespace", '<y xmlns="urn:q" xmlns:p="urn:p" p:a="1">t</y>'],
  ["a child in no namespace", '<y xmlns="urn:q"><z xmlns="">t</z></y>'],
  ["a child in another namespace", '<y xmlns="urn:q"><z xmlns="urn:r"><w xmlns="urn:q"/></z></y>'],
  ["no namespace", '<y xmlns="">t</y>'],
  ["a non-BMP character", '<y xmlns="urn:q">\u{1F600}&#x1F600;</y>'],
];

describe("dead properties", () => {
  it.each(DEAD_PROPERTIES)("%s read back as stored", async (_label, xml) => {
    const stored = childElements(parseXml(`<D:prop xmlns:D="DAV:">${xml}</D:prop>`))[0];
    if (!stored) throw new Error("no element");
    const w = setup();
    await w.put("/f.txt", "x");
    const patch = await w.dav("PROPPATCH", "/f.txt", {
      body: `<D:propertyupdate xmlns:D="DAV:"><D:set><D:prop>${xml}</D:prop></D:set></D:propertyupdate>`,
    });
    expect(patch.status).toBe(207);
    const query = (inner?: string) =>
      w.dav("PROPFIND", "/f.txt", {
        headers: { depth: "0" },
        body: inner === undefined ? undefined : propfindBody(inner),
      });
    const named =
      stored.ns === XML_NAMESPACE
        ? `<xml:${stored.local}/>`
        : `<${stored.local} xmlns="${stored.ns}"/>`;
    for (const inner of [undefined, "<D:allprop/>", `<D:prop>${named}</D:prop>`]) {
      const [entry] = multistatus(await (await query(inner)).text());
      const found = entry?.propstats[200]?.find(
        (prop) => prop.ns === stored.ns && prop.local === stored.local,
      );
      expect(found).toEqual(stored);
    }
    const [names] = multistatus(await (await query("<D:propname/>")).text());
    expect(names?.propstats[200]?.some((p) => p.ns === stored.ns && p.local === stored.local)).toBe(
      true,
    );
  });

  it("keeps the XML namespace one the reader accepts", () => {
    expect(XML_NAMESPACE).toBe("http://www.w3.org/XML/1998/namespace");
  });
});

// Each name is one href segment that the path decoder reads back, and the URL parser leaves it
// alone: every Unicode scalar value, alone, as a file and as a collection (Href.fst, path_roundtrip).
describe("href encoding", () => {
  it("round-trips every scalar value through the URL parser and parseDavPath", () => {
    const failures: number[] = [];
    for (let code = 1; code <= 0x10ffff; code += 1) {
      // `/` is not a name character, `.` alone is the dot segment, and a surrogate is not a scalar value.
      if (code === 0x2f || code === 0x2e || (code >= 0xd800 && code <= 0xdfff)) continue;
      const name = String.fromCodePoint(code);
      for (const collection of [false, true]) {
        const href = hrefOf(BASE, [name], collection);
        const { pathname } = new URL(`https://dav.example${href}`);
        const parsed = parseDavPath(pathname, BASE);
        if (pathname !== href || parsed?.length !== 1 || parsed[0] !== name) failures.push(code);
      }
    }
    expect(failures).toEqual([]);
    // About 2 million hrefs through the URL parser: 1 s on a quiet machine, several times that
    // beside the coverage run.
  }, 60_000);
});
