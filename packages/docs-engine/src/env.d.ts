// A stylesheet imported with `?url` is the address the host's bundler gives the built file; the
// engine's math styles are linked that way (markdown/mathLinks.ts).
declare module "*.css?url" {
  const href: string;
  export default href;
}
