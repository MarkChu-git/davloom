import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { SideNav } from "@astryxdesign/core/SideNav";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { LoomMark } from "@davloom/ui";
import { useRouterState } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState, type ReactNode } from "react";
import { REPOSITORY_URL } from "../content/nav";
import { GithubMark } from "./GithubMark";
import { NavMenu, type MenuLink } from "./NavMenu";
import { SearchPalette } from "./SearchPalette";
import { SearchTrigger } from "./SearchTrigger";
import { ThemeToggle } from "./ThemeToggle";

// On a phone the links of the top bar live in the menu. A component's own `display` is set by its
// own style, so the group sits in a stack (a flex box) that this hides as a whole.
const styles = stylex.create({
  links: { display: { default: "flex", "@media (max-width: 760px)": "none" } },
  // The page is prerendered, so which layout it has cannot wait for a script to measure the
  // screen: a sidebar that a script removes on a phone shifts the whole page when it does. The
  // shell is told it is never on a phone, and this hides the sidebar there; the menu has it.
  sideNav: { display: { default: null, "@media (max-width: 760px)": "none" } },
});

/** Opens the search on ⌘K or Ctrl+K, and on "/" outside a field, as the documentation sites do. */
const useSearchShortcut = (open: () => void) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : undefined;
      const typing =
        target !== undefined &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        open();
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);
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
  const [isSearching, setIsSearching] = useState(false);
  // The menu stays open for the page it was opened on, so a link inside it closes it by moving on.
  const [menuPath, setMenuPath] = useState<string | undefined>(undefined);
  const path = useRouterState({ select: (state) => state.location.pathname });
  useSearchShortcut(() => setIsSearching(true));
  const links: readonly MenuLink[] = [
    { label: "Docs", href: "/docs", isSelected: section === "docs" },
    { label: "API", href: "/reference", isSelected: section === "reference" },
    { label: "Quickstart", href: "/docs/quickstart", isSelected: false },
  ];
  return (
    <>
      <AppShell
        height="auto"
        variant="surface"
        mobileNav={{ breakpoint: "none" }}
        topNav={
          <TopNav
            label="Davloom"
            heading={<TopNavHeading logo={<LoomMark />} heading="Davloom" headingHref="/" />}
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
                <SearchTrigger onOpen={() => setIsSearching(true)} />
                <ThemeToggle />
                <Button
                  label="GitHub"
                  tooltip="GitHub"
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
      <SearchPalette isOpen={isSearching} onOpenChange={setIsSearching} />
    </>
  );
};
