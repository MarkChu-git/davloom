import mathStyles from "../styles/math.css?url";
import { hasMath } from "./math";

/** The stylesheet link of a page's head when its Markdown has a formula: KaTeX's fonts and styles come only then. */
export const mathLinks = (markdown: string): { rel: string; href: string }[] =>
  hasMath(markdown) ? [{ rel: "stylesheet", href: mathStyles }] : [];
