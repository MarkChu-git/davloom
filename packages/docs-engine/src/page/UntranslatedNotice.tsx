import { Banner } from "@astryxdesign/core/Banner";
import { useEngineT } from "../i18n/context";

// The note above a page shown in the fallback language because it has no translation in the
// language being read (Fumadocs' `fallbackLanguage`): the reader learns why the words changed.

/**
 * Says that the page is not translated into `language` and is shown in `fallback`, both the
 * languages' own names. Pass it as `DocPage`'s `notice` when `content.shownLocale` is not the
 * language being read.
 */
export const DocsUntranslatedNotice = ({
  language,
  fallback,
}: {
  language: string;
  fallback: string;
}) => {
  const t = useEngineT();
  return (
    <Banner
      status="info"
      title={t("doc.untranslated", { language, fallback })}
      collapsible={false}
    />
  );
};
