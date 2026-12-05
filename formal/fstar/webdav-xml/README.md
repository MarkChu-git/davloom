# F\* models: WebDAV XML and hrefs

Refinement-type models of what `packages/webdav` writes and reads as text, checked with F\*
2025.12.15 and z3. Each file starts with the TypeScript function and line it models. A model that
proves a property the code lacks is a finding; the test that reproduces it is
`packages/webdav/src/xml-roundtrip.test.ts`.

| File             | Models                                         | Proved                                                                                                                                                            |
| ---------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `XmlEscape.fst`  | `escapeText`, `escapeAttribute`, an XML reader | round trip of text and attribute values; a document that holds a name parses iff the name is made of XML characters; the fixed `escapeText` parses for any string |
| `Href.fst`       | `hrefOf`, `parseDavPath`, `encodeURIComponent` | `decode(encode(name)) = name`, injectivity, safe characters only, `parseDavPath(hrefOf(path)) = path` for files and collections, root included                    |
| `Namespaces.fst` | `parseClark`, `serializeElement`'s namespaces  | Clark round trip, and the reader takes the written element back for every element with distinct attribute names                                                   |

Run one: `PATH=<fstar>/bin:$PATH fstar.exe formal/fstar/webdav-xml/Href.fst`.

## Findings

Fixed in the same change (`packages/webdav/src/xml.ts`), each with a failing test first.

1. **A file name that XML 1.0 cannot hold breaks every PROPFIND of its folder.** `PUT /dav/a%01b`
   (also U+000B, U+001F, U+FFFE, U+FFFF) is accepted: the name law refuses only NUL and `/`. The next
   `PROPFIND` with `Depth: 1` on the folder, or `Depth: 0` on the file, writes the name raw in
   `<D:displayname>`, so the whole multistatus is not well-formed: the Dashboard's `DOMParser`
   returns a parse error and the folder cannot be listed. `XmlEscape.fst: esc_text_illegal`.
   Fix: such characters read as U+FFFD in text; the href still names the entry exactly.
2. **A dead property in the XML namespace** (`<xml:y/>` in PROPPATCH) is stored as
   `<y xmlns="http://www.w3.org/XML/1998/namespace"/>`, a default namespace that XML refuses, so every
   `allprop` PROPFIND of the file is unparseable. `Namespaces.fst: ser_shipped_xml`.
3. **A namespace with `}`** (`<y xmlns="urn:a}b">`) breaks `propname`: `parseClark` splits at the first
   `}`, so the empty element is written as `<b}y xmlns="urn:a"/>`. `Namespaces.fst: clark_first_wrong`.
4. **CR in a name, a property value or a lock owner reads back as LF** (`&#13;` was written raw).
   `XmlEscape.fst: esc_text_cr`. Attribute values were already right.

## Not modelled

The WHATWG URL parser (checked instead by an exhaustive test over every scalar value), saxes
itself (its error cases were probed by hand, and the reader model follows XML 1.0), the lock
token and `Second-N` text (the laws cover them), comments, processing instructions and prefixes in
property values (the parse drops or loses them; a `QName` in text such as `xsi:type="xs:int"` loses
its binding when stored).
