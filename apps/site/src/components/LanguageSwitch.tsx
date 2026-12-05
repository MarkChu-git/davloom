import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { useRouterState } from "@tanstack/react-router";
import { Check, Languages } from "lucide-react";
import { anchorAcross } from "../content/docs";
import { basePath, DOC_PAGES } from "../content/nav";
import { useT } from "../i18n/context";
import { LANGUAGE_NAMES, LOCALES, type Locale, withLocale, withoutLocale } from "../i18n/locale";
import { rememberLanguage } from "../i18n/store";

/**
 * The language of the site, one icon button on every screen width. Each language names itself in
 * its own words, so a reader finds theirs whichever language the page shows, and a choice goes to
 * the same page in the other language and is kept for the next visit.
 */
export const LanguageSwitch = () => {
  const t = useT();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const base = withoutLocale(path);
  const fragment = useRouterState({ select: (state) => state.location.hash }).replace(/^#/, "");
  const page = DOC_PAGES.find((candidate) => basePath(candidate) === base);
  // A heading's anchor comes from its text, so it differs between the languages of a page.
  const hashIn = (locale: Locale): string => {
    if (fragment === "") return "";
    return `#${page === undefined ? fragment : anchorAcross(page, t.locale, locale, fragment)}`;
  };
  return (
    <DropdownMenu
      button={{
        label: t("language.label"),
        tooltip: t("language.label"),
        variant: "ghost",
        size: "sm",
        isIconOnly: true,
        icon: <Languages size={18} aria-hidden />,
      }}
      hasChevron={false}
      placement="below"
      alignment="end"
      menuWidth="10rem"
      items={LOCALES.map((locale) => ({
        label: LANGUAGE_NAMES[locale],
        href: `${withLocale(base, locale)}${hashIn(locale)}`,
        onClick: () => rememberLanguage(locale),
        endContent: locale === t.locale ? <Check size={16} aria-hidden /> : undefined,
      }))}
    />
  );
};
