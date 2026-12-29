import { createDocsContent } from "@davloom/docs-engine/content";
import { nav } from "./site";

/** The text of every page, by its file's path from the root of the site. */
export const content = createDocsContent(nav, {
  sources: Object.fromEntries(
    Object.entries(
      import.meta.glob<string>("../content/**/*.md", {
        query: "?raw",
        import: "default",
        eager: true,
      }),
    ).map(([path, text]) => [path.replace("../", ""), text]),
  ),
});
