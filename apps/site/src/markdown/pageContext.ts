import { createContext, use } from "react";

export interface PageHeading {
  readonly id: string;
  readonly text: string;
  readonly level: number;
}

const PageContext = createContext<readonly PageHeading[]>([]);

/** Gives the blocks of a page the headings of the page they are in. */
export const PageHeadings = PageContext.Provider;

export const usePageHeadings = (): readonly PageHeading[] => use(PageContext);
