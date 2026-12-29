import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { Check, Languages } from "lucide-react";
import { useEffect } from "react";
import { useEngineT } from "../i18n/context";
import { useDocsChrome } from "./host";

/**
 * The language of the site, one icon button on every screen width. Each language names itself in
 * its own words, so a reader finds theirs whichever language the page shows, and a choice goes to
 * the same page in the other language and is kept for the next visit. The languages, and the
 * address of this page in each, are the host's (`DocsChromeHost.languages`).
 */
export const LanguageSwitch = () => {
  const t = useEngineT();
  const { locale: current } = t;
  const { languages, rememberLanguage } = useDocsChrome();
  // A Ctrl-click, a Cmd-click and a middle click open a language in a new tab, and the menu's rows
  // leave those to the browser without calling their own handler. The new tab runs the script in
  // <head>, which would send it back to the language stored before, so the choice is stored on the
  // click itself, which every kind of click and the keyboard's Enter make (formal/site Language).
  useEffect(() => {
    const remember = (event: MouseEvent) => {
      // A right click opens the browser's menu, which may copy the link: it is no choice.
      if (event.type === "auxclick" && event.button !== 1) return;
      const row = event.target instanceof Element ? event.target.closest("a[role=menuitem]") : null;
      const choice = languages.find((candidate) => candidate.href === row?.getAttribute("href"));
      if (choice !== undefined) rememberLanguage(choice.locale);
    };
    document.addEventListener("click", remember, true);
    document.addEventListener("auxclick", remember, true);
    return () => {
      document.removeEventListener("click", remember, true);
      document.removeEventListener("auxclick", remember, true);
    };
  }, [languages, rememberLanguage]);
  // With one language there is nothing to choose.
  if (languages.length < 2) return null;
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
      items={languages.map(({ locale, name, href }) => ({
        label: name,
        href,
        endContent: locale === current ? <Check size={16} aria-hidden /> : undefined,
      }))}
    />
  );
};
