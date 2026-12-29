import { buildIndex, createDocsFinder } from "@davloom/docs-engine/search";
import { content } from "./content";
import { nav } from "./site";

/** The search, a script of its own that loads when a reader first reaches for it. */
export const find = createDocsFinder(nav, (locale) =>
  buildIndex(nav, content.allSources(locale), locale),
);
