// A stand-in for `virtual:docs-engine/mermaid-diagrams` in the unit tests, which run without the
// site's Vite plugin and without a browser to draw in: the SVG of each diagram by its text, which a
// test fills. Empty, a page's diagrams are the ones the reader's browser would draw.

const diagrams: Record<string, string> = {};

export default diagrams;
