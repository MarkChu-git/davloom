// What the engine reads from the text of a Mermaid diagram, with no React and no Mermaid: the name a
// reader is told, the key a drawn diagram is kept under and the width it was drawn at.

/**
 * The value of a Mermaid accessibility line, `accTitle: …` or `accDescr: …`, at the margin of the
 * diagram's text or indented, or undefined. Read line by line, as the rest of the engine's scanners.
 */
export const accessibilityLine = (
  source: string,
  name: "accTitle" | "accDescr",
): string | undefined => {
  for (const line of source.split("\n")) {
    const text = line.trim();
    if (!text.startsWith(name)) continue;
    let at = name.length;
    while (text[at] === " " || text[at] === "\t") at++;
    if (text[at] !== ":") continue;
    const value = text.slice(at + 1).trim();
    if (value !== "") return value;
  }
  return undefined;
};

/**
 * The key a drawn diagram is kept under in the browser and in the page: FNV-1a of its text, in
 * base 36. It names the diagram in the page's HTML, so the browser finds what the build drew.
 */
export const diagramKey = (source: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < source.length; index++) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `m${hash.toString(36)}`;
};

/**
 * The width a diagram was drawn at, in pixels: the third number of its `viewBox`, rounded. Zero
 * when the SVG has none, which leaves the diagram to the width of the page.
 */
export const naturalWidth = (svg: string): number => {
  const start = svg.indexOf('viewBox="');
  if (start === -1) return 0;
  const end = svg.indexOf('"', start + 9);
  const numbers = svg
    .slice(start + 9, end)
    .split(/[\s,]+/)
    .map(Number);
  const width = numbers[2];
  return width === undefined || !Number.isFinite(width) || width < 0 ? 0 : Math.round(width);
};
