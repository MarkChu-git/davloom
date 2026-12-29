import { DocPage, PageActions } from "@davloom/docs-engine";
import type { SitePage } from "@davloom/docs-engine/site";
import { content } from "./content";
import { Frame } from "./Frame";
import { nav } from "./site";

/** What the links to the pages before and after say. */
const target = (other: SitePage | undefined) =>
  other && { label: other.label, href: nav.docPath(other, "en"), description: other.description };

/** A page of the documentation. */
export const Page = ({ page }: { page: SitePage }) => {
  const { previous, next } = nav.neighbours(page);
  const resolve = (text: string) => nav.rewriteLinks(page.file, text, "en", content.anchorIn("en"));
  return (
    <Frame page={page}>
      <DocPage
        markdown={resolve(content.sourceOf(page, "en"))}
        resolveLinks={resolve}
        trailLabel="Where this page is"
        crumbs={[{ label: "Documentation", href: "/docs" }, { label: page.label }]}
        actions={
          <PageActions
            markdown={content.sourceOf(page, "en")}
            viewHref={nav.markdownPath(page, "en")}
            assistants={{
              claude: nav.assistantUrl("claude", page, "en"),
              chatgpt: nav.assistantUrl("chatgpt", page, "en"),
            }}
          />
        }
        links={[{ label: "Edit this page", href: nav.editUrl(page, "en") }]}
        previous={target(previous)}
        next={target(next)}
      />
    </Frame>
  );
};
