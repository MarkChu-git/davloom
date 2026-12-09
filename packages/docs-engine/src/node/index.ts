// Build-time helpers for Node and Bun: the files a site writes beside its pages and the dates its
// pages were last changed on. A bundler config and a build script import this entry; a page never does.

export { gitFileDates, siteFiles, writeSiteFiles } from "./files";
export type { SiteFilesOptions } from "./files";
