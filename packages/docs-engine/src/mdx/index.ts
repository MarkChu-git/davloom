// The components an MDX page can name (`mdxComponents`), which a host gives `createMdxPages`
// (`./mdx/pages`), and `useMDXComponents` for a host that compiles with a provider instead
// (`docsMdx({ providerImportSource })`). Only a host with MDX pages imports this entry; `./mdx/vite`
// compiles the pages.

export {
  Accordion,
  Accordions,
  Callout,
  Card,
  Cards,
  DocsMdxBody,
  DocsMdxSlot,
  File,
  Files,
  Folder,
  InlineTOC,
  mdxComponents,
  resolveHref,
  Step,
  Steps,
  Tab,
  Tabs,
  useMDXComponents,
} from "./components";
export type { CardProps, MdxComponents } from "./components";
export { MDX_INLINE_MARK, MDX_SLOT_LANGUAGE } from "./slots";
