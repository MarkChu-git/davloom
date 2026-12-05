import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { useRouterState } from "@tanstack/react-router";
import { Check, Languages } from "lucide-react";
import { useEffect, useMemo } from "react";
import { anchorAcross } from "../content/docs";
import { basePath, DOC_PAGES } from "../content/nav";
import { useT } from "../i18n/context";
import { LANGUAGE_NAMES, LOCALES, withLocale, withoutLocale } from "../i18n/locale";
import { rememberLanguage } from "../i18n/store";

/**
 * The language of the site, one icon button on every screen width. Each language names itself in
 * its own words, so a reader finds theirs whichever language the page shows, and a choice goes to
 * the same page in the other language and is kept for the next visit.
 */
export const LanguageSwitch = () => {
  const t = useT();
  const { locale: current } = t;
  const path = useRouterState({ select: (state) => state.location.pathname });
  const base = withoutLocale(path);
  const fragment = useRouterState({ select: (state) => state.location.hash }).replace(/^#/, "");
  const page = DOC_PAGES.find((candidate) => basePath(candidate) === base);
  // A heading's anchor comes from its text, so it differs between the languages of a page.
  const choices = useMemo(
    () =>
      LOCALES.map((locale) => {
        const hash =
          fragment === ""
            ? ""
            : `#${page === undefined ? fragment : anchorAcross(page, current, locale, fragment)}`;
        return { locale, href: `${withLocale(base, locale)}${hash}` };
      }),
    [base, fragment, page, current],
  );
  // A Ctrl-click, a Cmd-click and a middle click open a language in a new tab, and the menu's rows
  // leave those to the browser without calling their own handler. The new tab runs the script in
  // <head>, which would send it back to the language stored before, so the choice is stored on the
  // click itself, which every kind of click and the keyboard's Enter make (formal/site Language).
  useEffect(() => {
    const remember = (event: MouseEvent) => {
      // A right click opens the browser's menu, which may copy the link: it is no choice.
      if (event.type === "auxclick" && event.button !== 1) return;
      const row = event.target instanceof Element ? event.target.closest("a[role=menuitem]") : null;
      const choice = choices.find((candidate) => candidate.href === row?.getAttribute("href"));
      if (choice !== undefined) rememberLanguage(choice.locale);
    };
    document.addEventListener("click", remember, true);
    document.addEventListener("auxclick", remember, true);
    return () => {
      document.removeEventListener("click", remember, true);
      document.removeEventListener("auxclick", remember, true);
    };
  }, [choices]);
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
      items={choices.map(({ locale, href }) => ({
        label: LANGUAGE_NAMES[locale],
        href,
        endContent: locale === current ? <Check size={16} aria-hidden /> : undefined,
      }))}
    />
  );
};
