import { createContext, use } from "react";

export interface PageHeading {
  readonly id: string;
  readonly text: string;
  readonly level: number;
  /** `hidden`: left out of the tables of contents (`[!toc]`). */
  readonly toc?: "hidden" | "only";
}

const PageContext = createContext<readonly PageHeading[]>([]);

/** Gives the blocks of a page the headings of the page they are in. */
export const PageHeadings = PageContext.Provider;

export const usePageHeadings = (): readonly PageHeading[] => use(PageContext);

const LinksContext = createContext<(markdown: string) => string>((markdown) => markdown);

/**
 * Gives the blocks of a page the way the page's links are resolved, for Markdown that a block holds
 * inside a code fence, where the page's own pass leaves links alone: an example shows its Markdown
 * as written and what it draws with its links resolved.
 */
export const PageLinks = LinksContext.Provider;

export const useResolveLinks = (): ((markdown: string) => string) => use(LinksContext);

const ExampleContext = createContext(false);

/** Marks what an example draws: its headings are parts of the example, not anchors of the page. */
export const InExample = ExampleContext.Provider;

export const useInExample = (): boolean => use(ExampleContext);
