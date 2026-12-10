// What a host's route needs for a page with a Mermaid diagram, without the renderer and without
// Mermaid: whether the page has one, the diagrams the build drew, and the provider of the host's
// Mermaid for a diagram the build did not draw.
export { DocsMermaidProvider } from "./context";
export {
  drawnDiagram,
  loadMermaidFor,
  type DocsMermaid,
  type MermaidApi,
  type MermaidRuntime,
} from "./host";
export {
  DEFAULT_FONT_FAMILY,
  DEFAULT_PALETTES,
  DEFAULT_SETTINGS,
  type MermaidPalette,
  type MermaidPalettes,
  type MermaidSettings,
} from "./config";
export { hasMermaid } from "./detect";
