import { DocPage as EngineDocPage, PageActions } from "@davloom/docs-engine";
import { mdxComponents } from "@davloom/docs-engine/mdx";
import { DocsMermaidProvider } from "@davloom/docs-engine/mermaid";
import { MessageSquareWarning } from "lucide-react";
import { useCallback, useMemo } from "react";
import { DocsPageLinks } from "@davloom/docs-engine/graph";
import { anchorIn, lastUpdated, sourceOf } from "../content/docs";
import { docsGraph } from "../content/graph";
import { siteMermaid } from "../content/mermaid";
import { mdxPages } from "../content/pages";
import {
  assistantUrl,
  contentFile,
  docPath,
  editUrl,
  feedbackUrl,
  GRAPH_PATH,
  groupOf,
  groupTitle,
  markdownPath,
  neighbours,
  pageText,
  rewriteLinks,
  type DocPage,
} from "../content/nav";
import { useT } from "../i18n/context";
import { withLocale } from "../i18n/locale";
import { GithubMark } from "./GithubMark";
import { docsNavigation } from "./Sidebars";
import { SiteShell } from "./SiteShell";
import { TocRail } from "./TocRail";

/** One page of the documentation: the engine's page with this site's content and links in it. */
export const DocView = ({ page }: { page: DocPage }) => {
  const t = useT();
  const { locale } = t;
  const markdown = useMemo(
    () => rewriteLinks(page.file, sourceOf(page, locale), locale, anchorIn(locale)),
    [page, locale],
  );
  // An example's Markdown sits in a fence, which the pass above leaves alone; its preview needs it.
  const resolveLinks = useCallback(
    (text: string) => rewriteLinks(page.file, text, locale, anchorIn(locale)),
    [page, locale],
  );
  // A page written in MDX shows its own content; `markdown` still gives its headings.
  const file = contentFile(page.file, locale);
  const { previous, next } = neighbours(page);
  const group = groupOf(page);
  const target = (other: DocPage) => ({
    label: pageText(other, locale).label,
    href: docPath(other, locale),
  });
  return (
    <SiteShell navigation={docsNavigation(page, locale)} section="docs">
      <DocsMermaidProvider value={siteMermaid}>
        <EngineDocPage
          markdown={markdown}
          body={
            mdxPages.isMdx(file) ? (
              <mdxPages.Page file={file} components={mdxComponents} />
            ) : undefined
          }
          resolveLinks={resolveLinks}
          trailLabel={t("doc.breadcrumb")}
          crumbs={[
            { label: t("nav.docs"), href: withLocale("/docs", locale) },
            ...(group === undefined ? [] : [{ label: groupTitle(group.title, locale) }]),
            { label: pageText(page, locale).label },
          ]}
          actions={
            <PageActions
              markdown={sourceOf(page, locale)}
              viewHref={markdownPath(page, locale)}
              assistants={{
                claude: assistantUrl("claude", page, locale),
                chatgpt: assistantUrl("chatgpt", page, locale),
              }}
            />
          }
          links={[
            { label: t("doc.edit"), href: editUrl(page, locale), icon: <GithubMark /> },
            {
              label: t("doc.feedback"),
              href: feedbackUrl(page, pageText(page, locale).label, locale),
              icon: <MessageSquareWarning size={16} aria-hidden />,
            },
          ]}
          updated={lastUpdated(page, locale)}
          previous={previous === undefined ? undefined : target(previous)}
          next={next === undefined ? undefined : target(next)}
          renderRail={(rail) => <TocRail {...rail} />}
          related={
            <DocsPageLinks
              graph={docsGraph(locale)}
              page={page.file}
              graphHref={withLocale(GRAPH_PATH, locale)}
            />
          }
        />
      </DocsMermaidProvider>
    </SiteShell>
  );
};
