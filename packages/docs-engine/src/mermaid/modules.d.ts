// The modules `docsMermaid()` of `@davloom/docs-engine/build` gives a Vite host. A host names this
// file once, `/// <reference types="@davloom/docs-engine/mermaid-modules" />`, to import them.

declare module "virtual:docs-engine/mermaid-diagrams" {
  /** The SVG of each diagram the build drew, by the diagram's text. */
  const diagrams: Readonly<Record<string, string>>;
  export default diagrams;
}

declare module "virtual:docs-engine/mermaid-runtime" {
  /** Mermaid, loaded on demand, and the settings the build draws with. */
  const runtime: import("./host").MermaidRuntime;
  export default runtime;
}
