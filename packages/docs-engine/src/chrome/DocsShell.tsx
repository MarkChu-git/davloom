import { AppShell } from "@astryxdesign/core/AppShell";
import { HStack } from "@astryxdesign/core/Layout";
import { SideNav } from "@astryxdesign/core/SideNav";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import * as stylex from "@stylexjs/stylex";
import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useDocsChrome, type DocsSearchHost } from "./host";
import { LanguageSwitch } from "./LanguageSwitch";
import { lazyOptional } from "./lazyOptional";
import { NavEntries, type DocsNavigation, type DocsTopLink } from "./nav";
import { NavMenu } from "./NavMenu";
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
  // The hidden menu button leaves a 4px gap after the last icon, which the 6.6px takes into account.
  bar: { paddingInlineEnd: { default: "6.6px", "@media (max-width: 760px)": "10.3px" } },
  // The page is prerendered, so which layout it has cannot wait for a script to measure the
  // screen: a sidebar that a script removes on a phone shifts the whole page when it does. The
  // shell is told it is never on a phone, and this hides the sidebar there; the menu has it.
  sideNav: { display: { default: null, "@media (max-width: 760px)": "none" } },
});

interface PaletteProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

/**
 * The search palette and the host's index load when a reader first reaches for the search: a
 * visitor who never searches does not download them, and a page that needs none of the
 * documentation's text (the landing page) does not carry them. Both load together, so the palette
 * opens with its index at hand. Either one that cannot be fetched, because a deploy replaced it or
 * the network failed, leaves the search out: the page stands.
 */
const useSearchPalette = (search: DocsSearchHost) =>
  useMemo(() => {
    const load = () => Promise.all([import("./SearchPalette"), search.load()]);
    const started: { loading?: ReturnType<typeof load> } = {};
    const loadOnce = () => (started.loading ??= load());
    const Palette = lazyOptional<PaletteProps>(() =>
      loadOnce().then(([{ SearchPalette }, find]) => {
        const Loaded = (props: PaletteProps) => <SearchPalette {...props} find={find} />;
        return Loaded;
      }),
    );
    return { Palette, preload: () => void loadOnce().catch(() => undefined) };
  }, [search]);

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

/** What names the site in the top bar: its mark and name, which link to its home page. */
export interface DocsBrand {
  readonly name: string;
  /** The address of the home page, in the language of the page. */
  readonly href: string;
  /** The site's mark, shown before the name. */
  readonly logo: ReactNode;
}

/**
 * The frame of every page: the top bar with the search, the language and the color mode, and the
 * sidebar a page of the documentation or of the API reference passes. A page with no `navigation`
 * (the landing page) has none. It needs `DocsChromeProvider` and `DocsEngineProvider` above it.
 */
export const DocsShell = ({
  children,
  brand,
  links,
  navigation,
  actions,
}: {
  children: ReactNode;
  brand: DocsBrand;
  /** The links of the top bar, which a phone's menu lists too. */
  links: readonly DocsTopLink[];
  /** The sidebar of the page; a phone's menu lists it after the links. */
  navigation?: DocsNavigation;
  /** Buttons after the language and the color mode, such as a link to the source code. */
  actions?: ReactNode;
}) => {
  const host = useDocsChrome();
  const { Palette, preload } = useSearchPalette(host.search);
  const [isSearching, setIsSearching] = useState(false);
  // Once the palette has been wanted it stays mounted, so closing it can animate.
  const [hasSearched, setHasSearched] = useState(false);
  const openSearch = useCallback(() => {
    preload();
    setHasSearched(true);
    setIsSearching(true);
  }, [preload]);
  // The menu stays open for the page it was opened on, so a link inside it closes it by moving on.
  const [menuPath, setMenuPath] = useState<string | undefined>(undefined);
  const path = host.pathname;
  useSearchShortcut(openSearch, isSearching);
  useSettledFragment();
  // Marks the page once its frame has handlers, so a test (or a script) that acts on the
  // prerendered HTML waits for this instead of clicking a button that does nothing yet.
  useEffect(() => {
    document.documentElement.setAttribute("data-hydrated", "true");
  }, []);
  const entries =
    navigation === undefined ? undefined : <NavEntries entries={navigation.entries} />;
  return (
    <>
      <AppShell
        height="auto"
        variant="surface"
        mobileNav={{ breakpoint: "none" }}
        topNav={
          <TopNav
            xstyle={styles.bar}
            label={brand.name}
            heading={
              <TopNavHeading logo={brand.logo} heading={brand.name} headingHref={brand.href} />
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
                <SearchTrigger onOpen={openSearch} onIntent={preload} />
                <LanguageSwitch />
                <ThemeToggle />
                {actions}
                <NavMenu
                  isOpen={menuPath === path}
                  onOpenChange={(isOpen) => setMenuPath(isOpen ? path : undefined)}
                  links={links}
                >
                  {entries}
                </NavMenu>
              </>
            }
          />
        }
        sideNav={
          navigation === undefined ? undefined : (
            <SideNav aria-label={navigation.label} xstyle={styles.sideNav}>
              {entries}
            </SideNav>
          )
        }
      >
        {children}
      </AppShell>
      {hasSearched ? (
        <Suspense fallback={null}>
          <Palette isOpen={isSearching} onOpenChange={setIsSearching} />
        </Suspense>
      ) : null}
    </>
  );
};
