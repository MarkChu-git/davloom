// Build-time helpers for Node and Bun: the files a site writes beside its pages, the dates its
// pages were last changed on, and the Mermaid diagrams drawn in a headless browser. A bundler config
// and a build script import this entry; a page never does.

export { gitFileDates, siteFiles, writeSiteFiles } from "./files";
export type { SiteFilesOptions } from "./files";
export {
  BROWSER_DRAW,
  DIAGRAMS_MODULE,
  MermaidBuildError,
  RENDERER_VERSION,
  RUNTIME_MODULE,
  asServedScript,
  docsMermaid,
  mermaidFiles,
  renderMermaid,
} from "./mermaid";
export type {
  DocsMermaidOptions,
  MermaidRenderOptions,
  RenderBrowser,
  RenderPage,
} from "./mermaid";
export { mermaidSources } from "../mermaid/collect";
export { pageSourceFromDisk } from "./source";
