import { DocPage, PageActions } from "@davloom/docs-engine";
import { DocsUntranslatedNotice } from "@davloom/docs-engine/page";
import type { SitePage } from "@davloom/docs-engine/site";
import { content } from "./content";
import { Frame } from "./Frame";
import { type Locale, nav, withLocale } from "./site";
import { WORDS } from "./words";

/** A page of the documentation. */
export const Page = ({ page, locale }: { page: SitePage; locale: Locale }) => {
  const words = WORDS[locale];
  const markdown = content.sourceOf(page, locale);
  // The language of the text, which is another one where the page has no translation yet.
  const shown = content.shownLocale(page, locale);
  const names = nav.locales.LANGUAGE_NAMES;
  const { previous, next } = nav.neighbours(page);
  const target = (other: SitePage | undefined) =>
    other && { ...nav.pageText(other, locale), href: nav.docPath(other, locale) };
  const resolve = (text: string) =>
    nav.rewriteLinks(page.file, text, locale, content.anchorIn(locale));
  return (
    <Frame page={page} locale={locale}>
      <DocPage
        markdown={resolve(markdown)}
        resolveLinks={resolve}
        trailLabel={words.trail}
        crumbs={[
          { label: words.documentation, href: withLocale("/docs", locale) },
          { label: nav.pageText(page, locale).label },
        ]}
        notice={
          shown === locale ? undefined : (
            <DocsUntranslatedNotice language={names[locale]} fallback={names[shown]} />
          )
        }
        actions={
          <PageActions
            markdown={markdown}
            viewHref={nav.markdownPath(page, locale)}
            assistants={{
              claude: nav.assistantUrl("claude", page, locale),
              chatgpt: nav.assistantUrl("chatgpt", page, locale),
            }}
          />
        }
        links={[{ label: words.edit, href: nav.editUrl(page, shown) }]}
        previous={target(previous)}
        next={target(next)}
      />
    </Frame>
  );
};
