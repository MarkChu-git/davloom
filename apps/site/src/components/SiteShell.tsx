import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { SideNav } from "@astryxdesign/core/SideNav";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { LoomMark } from "@davloom/ui";
import { useRouterState } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { REPOSITORY_URL } from "../content/nav";
import { useT } from "../i18n/context";
import { withLocale } from "../i18n/locale";
import { GithubMark } from "./GithubMark";
import { LanguageSwitch } from "./LanguageSwitch";
import { lazyOptional } from "./lazyOptional";
import { NavMenu, type MenuLink } from "./NavMenu";
import { SearchTrigger } from "./SearchTrigger";
import { ThemeToggle } from "./ThemeToggle";
import { useSettledFragment } from "./useSettledFragment";

// On a phone the links of the top bar live in the menu. A component's own `display` is set by its
// own style, so the group sits in a stack (a flex box) that this hides as a whole.
const styles = stylex.create({
  links: { display: { default: "flex", "@media (max-width: 760px)": "none" } },
  // The mark has 9.3px of space inside its box and the last icon 7px, so the box edges are the
  // same distance from the window's sides (8px) while the drawn edges are not: 17.3px on the left,
  // 18.7px (2.3px less on a phone) on the right. The padding on the right makes the inks equal.
  // The hidden menu button leaves a 4px gap after the GitHub icon, which the 6.6px takes into account.
  bar: { paddingInlineEnd: { default: "6.6px", "@media (max-width: 760px)": "10.3px" } },
  // The page is prerendered, so which layout it has cannot wait for a script to measure the
  // screen: a sidebar that a script removes on a phone shifts the whole page when it does. The
  // shell is told it is never on a phone, and this hides the sidebar there; the menu has it.
  sideNav: { display: { default: null, "@media (max-width: 760px)": "none" } },
});

// The palette holds the text of every page for its index, so it loads when it is first wanted:
// a visitor who never searches does not download it, and a page that needs none of the
// documentation's text (the landing page) does not carry it.
const loadSearchPalette = () => import("./SearchPalette");
const SearchPalette = lazyOptional(() => loadSearchPalette().then((m) => m.SearchPalette));

/** Opens the search on ⌘K or Ctrl+K, and on "/" outside a field, as the documentation sites do. */
const useSearchShortcut = (open: () => void, isOpen: boolean) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : undefined;
      // The search's own field stays focused while the dialog fades out (a second in WebKit), but
      // by then the visitor is no longer typing in it.
      const leaving = !isOpen && target?.closest('[class*="astryx-command-palette"]') != null;
      const typing =
        target !== undefined &&
        !leaving &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        open();
      } else if (
        event.key === "/" &&
        !typing &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isOpen]);
};

/**
 * The frame of every page: the top bar with the search and the color mode, and the sidebar a page
 * of the documentation or of the API reference passes. The landing page passes none.
 */
export const SiteShell = ({
  children,
  navigation,
  section,
}: {
  children: ReactNode;
  /** The sections of the sidebar a page of the documentation or of the API reference passes. */
  navigation?: { label: string; sections: ReactNode };
  section: "home" | "docs" | "reference";
}) => {
  const t = useT();
  const { locale } = t;
  const [isSearching, setIsSearching] = useState(false);
  // Once the palette has been wanted it stays mounted, so closing it can animate.
  const [hasSearched, setHasSearched] = useState(false);
  const openSearch = useCallback(() => {
    setHasSearched(true);
    setIsSearching(true);
  }, []);
  // The menu stays open for the page it was opened on, so a link inside it closes it by moving on.
  const [menuPath, setMenuPath] = useState<string | undefined>(undefined);
  const path = useRouterState({ select: (state) => state.location.pathname });
  useSearchShortcut(openSearch, isSearching);
  useSettledFragment();
  // Marks the page once its frame has handlers, so a test (or a script) that acts on the
  // prerendered HTML waits for this instead of clicking a button that does nothing yet.
  useEffect(() => {
    document.documentElement.setAttribute("data-hydrated", "true");
  }, []);
  const links: readonly MenuLink[] = [
    { label: t("nav.docs"), href: withLocale("/docs", locale), isSelected: section === "docs" },
    {
      label: t("nav.api"),
      href: withLocale("/reference", locale),
      isSelected: section === "reference",
    },
    { label: t("nav.quickstart"), href: withLocale("/docs/quickstart", locale), isSelected: false },
  ];
  return (
    <>
      <AppShell
        height="auto"
        variant="surface"
        mobileNav={{ breakpoint: "none" }}
        topNav={
          <TopNav
            xstyle={styles.bar}
            label={t("brand.name")}
            heading={
              <TopNavHeading
                logo={<LoomMark />}
                heading={t("brand.name")}
                headingHref={withLocale("/", locale)}
              />
            }
            startContent={
              <HStack xstyle={styles.links}>
                {links.map((link) => (
                  <TopNavItem
                    key={link.href}
                    label={link.label}
                    href={link.href}
                    isSelected={link.isSelected}
                  />
                ))}
              </HStack>
            }
            endContent={
              <>
                <SearchTrigger onOpen={openSearch} onIntent={() => void loadSearchPalette()} />
                <LanguageSwitch />
                <ThemeToggle />
                <Button
                  label={t("github.label")}
                  tooltip={t("github.label")}
                  variant="ghost"
                  size="sm"
                  isIconOnly
                  icon={<GithubMark />}
                  href={REPOSITORY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                />
                <NavMenu
                  isOpen={menuPath === path}
                  onOpenChange={(isOpen) => setMenuPath(isOpen ? path : undefined)}
                  links={links}
                >
                  {navigation?.sections}
                </NavMenu>
              </>
            }
          />
        }
        sideNav={
          navigation === undefined ? undefined : (
            <SideNav aria-label={navigation.label} xstyle={styles.sideNav}>
              {navigation.sections}
            </SideNav>
          )
        }
      >
        {children}
      </AppShell>
      {hasSearched ? (
        <Suspense fallback={null}>
          <SearchPalette isOpen={isSearching} onOpenChange={setIsSearching} />
        </Suspense>
      ) : null}
    </>
  );
};
