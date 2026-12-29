import { AppShell } from "@astryxdesign/core/AppShell";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { SideNav } from "@astryxdesign/core/SideNav";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import * as stylex from "@stylexjs/stylex";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useDocsChrome, type DocsSearchHost } from "./host";
import { LanguageSwitch } from "./LanguageSwitch";
import { placeLinks, type ResolvedTopLink } from "./links";
import { NavEntries, NewTabLink, NewTabMark, type DocsNavigation, type DocsTopLink } from "./nav";
import { NavMenu } from "./NavMenu";
import { SearchTrigger } from "./SearchTrigger";
import { isField, type DocsHotKey } from "./hotkey";
import { ThemeHotKey } from "./ThemeHotKey";
import { ThemeToggle } from "./ThemeToggle";
import { useFocusOnMove } from "./useFocusOnMove";
import { useSettledFragment } from "./useSettledFragment";

// On a phone the links of the top bar live in the menu. A component's own `display` is set by its
// own style, so the group sits in a stack (a flex box) that this hides as a whole.
const styles = stylex.create({
  links: { display: { default: "flex", "@media (max-width: 760px)": "none" } },
  // The mark has 9.3px of space inside its box and the last icon 7px, so the box edges are the
  // same distance from the window's sides (8px) while the drawn edges are not: 17.3px on the left,
  // 18.7px (2.3px less on a phone) on the right. The padding on the right makes the inks equal.
  // The hidden menu button leaves a 4px gap after the last icon, which the 6.6px takes into account.
  // On paper the page prints without the bar and the sidebar, which are for finding a page.
  bar: {
    paddingInlineEnd: { default: "6.6px", "@media (max-width: 760px)": "10.3px" },
    // A style given here replaces the bar's own `flex`, so it is said again.
    display: { default: "flex", "@media print": "none" },
  },
  // The page is prerendered, so which layout it has cannot wait for a script to measure the
  // screen: a sidebar that a script removes on a phone shifts the whole page when it does. The
  // shell is told it is never on a phone, and this hides the sidebar there; the menu has it.
  // A style given here replaces the sidebar's own `flex`, so it is said again: as a block, its
  // list keeps the height of all its links, and the links below the window are cut off where
  // no wheel or finger can scroll to them.
  sideNav: {
    display: { default: "flex", "@media (max-width: 760px)": "none", "@media print": "none" },
  },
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
 *
 * The loaded palette is put on the page at once (`flushSync`), not by a `lazy` component, whose
 * late mount may paint before its effects run: the palette starts its list of every page in an
 * effect, so its field would show first, and words typed into it at once (or an Escape) would be
 * overwritten (or lost) when the list arrived.
 */
const loading = new WeakMap<DocsSearchHost, Promise<ComponentType<PaletteProps>>>();

/**
 * The palette over a host's index, loaded once for each host. A load that failed is forgotten, so
 * the next search asks again instead of staying without a palette until the page is reloaded.
 */
const loadPalette = (search: DocsSearchHost): Promise<ComponentType<PaletteProps>> => {
  const started = loading.get(search);
  if (started !== undefined) return started;
  const load = Promise.all([import("./SearchPalette"), search.load()]).then(
    ([{ SearchPalette }, find]) => {
      const Loaded = (props: PaletteProps) => <SearchPalette {...props} find={find} />;
      return Loaded;
    },
  );
  loading.set(search, load);
  // Until it settles, `load` is what the map holds for the host: nothing else is put there.
  load.catch(() => loading.delete(search));
  return load;
};

const useSearchPalette = (search: DocsSearchHost) => {
  const [Palette, setPalette] = useState<ComponentType<PaletteProps> | undefined>(undefined);
  const preload = useCallback(() => {
    loadPalette(search).then(
      (Loaded) => flushSync(() => setPalette(() => Loaded)),
      () => undefined,
    );
  }, [search]);
  return { Palette, preload };
};

/**
 * What opens the search from the keyboard (Fumadocs' `search.hotKey`): every key of a combination
 * at once, each a key name (`"k"`) or a test of the key event. The default is ⌘K or Ctrl+K, and
 * "/" outside a field.
 */
export type DocsSearchHotKey = readonly (string | ((event: KeyboardEvent) => boolean))[];

/** The search's options (Fumadocs' `searchToggle` and `search.hotKey`). */
export interface DocsSearchOptions {
  /** Shows the search button and listens for its keys. Default `true`. */
  readonly enabled?: boolean;
  /** The keys that open the search, in place of the default ones. */
  readonly hotKey?: DocsSearchHotKey;
}

/** Whether a key event is the combination: every part matches it, as Fumadocs' search checks. */
export const matchesCombination = (combination: DocsSearchHotKey, event: KeyboardEvent): boolean =>
  combination.length > 0 &&
  combination.every((part) =>
    typeof part === "string" ? event.key.toLowerCase() === part.toLowerCase() : part(event),
  );

/** Opens the search on ⌘K or Ctrl+K, and on "/" outside a field, as the documentation sites do. */
const useSearchShortcut = (
  open: () => void,
  isOpen: boolean,
  { enabled = true, hotKey }: DocsSearchOptions,
) => {
  useEffect(() => {
    if (!enabled) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : undefined;
      // The search's own field stays focused while the dialog fades out (a second in WebKit), but
      // by then the visitor is no longer typing in it.
      const leaving = !isOpen && target?.closest('[class*="astryx-command-palette"]') != null;
      const typing = !leaving && isField(target ?? null);
      if (hotKey !== undefined) {
        // A key with no Ctrl or ⌘ held is the reader's own while they write in a field.
        if (typing && !event.ctrlKey && !event.metaKey) return;
        if (matchesCombination(hotKey, event)) {
          event.preventDefault();
          open();
        }
        return;
      }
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
  }, [open, isOpen, enabled, hotKey]);
};

/** The color mode control of the top bar (Fumadocs' `themeSwitch` and `theme.hotKey`). */
export interface DocsShellThemeSwitch {
  /** Shows the control. Default `true`. */
  readonly enabled?: boolean;
  /**
   * A key that flips light and dark from anywhere on the page but a field or a dialog, such as
   * `"d"`. Default none.
   */
  readonly hotKey?: DocsHotKey | false;
  /** Fades the page from one mode to the other (a View Transition). Default `false`. */
  readonly transition?: boolean;
  /**
   * The control in place of the button that flips light and dark (Fumadocs' `component`), such as
   * `<ThemeSwitch mode="light-dark-system" />`, which offers the device's own mode as well.
   */
  readonly component?: ReactNode;
}

/** A link of the top bar: an address of the site, or another site's in a new tab, marked so. */
const TopLink = ({ link }: { link: ResolvedTopLink }) => (
  <TopNavItem
    label={link.label}
    href={link.href}
    isSelected={link.isSelected}
    icon={link.icon === undefined ? undefined : <Icon icon={link.icon} size="sm" />}
    as={link.external ? NewTabLink : undefined}
  >
    {link.external ? (
      <>
        {link.label}
        <NewTabMark />
      </>
    ) : undefined}
  </TopNavItem>
);

/**
 * A part of the page that React hydrates after the frame around it, in steps that let the browser
 * answer in between: a boundary already drawn from the prerendered HTML is hydrated at the lowest
 * priority, time-sliced, so the sidebar and the page's text do not make one long task with the top
 * bar. Nothing in it waits for anything, so the prerendered HTML is the same; a click on it before
 * then hydrates it at once and is replayed.
 */
const Later = ({ children, onReady }: { children: ReactNode; onReady?: () => void }) => (
  <Suspense fallback={null}>
    {onReady === undefined ? null : <Ready onReady={onReady} />}
    {children}
  </Suspense>
);

/** Says when the part it is in has handlers: its effect runs once the part is hydrated. */
const Ready = ({ onReady }: { onReady: () => void }) => {
  useEffect(() => {
    onReady();
  }, [onReady]);
  return null;
};

/** What names the site in the top bar: its mark and name, which link to its home page. */
export interface DocsBrand {
  readonly name: string;
  /** The address of the home page, in the language of the page. */
  readonly href: string;
  /** The site's mark, shown before the name. */
  readonly logo?: ReactNode;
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
  navChildren,
  search = {},
  themeSwitch = {},
}: {
  children: ReactNode;
  brand: DocsBrand;
  /** The links of the top bar, which a phone's menu lists too unless a link says otherwise. */
  links: readonly DocsTopLink[];
  /** The sidebar of the page; a phone's menu lists it after the links. */
  navigation?: DocsNavigation;
  /** Buttons after the language and the color mode, such as a link to the source code. */
  actions?: ReactNode;
  /** More of the top bar, after its links (Fumadocs' `nav.children`), such as a version's name. */
  navChildren?: ReactNode;
  /** The search's button and keys. */
  search?: DocsSearchOptions;
  /** The color mode control of the top bar. */
  themeSwitch?: DocsShellThemeSwitch;
}) => {
  const host = useDocsChrome();
  const { Palette, preload } = useSearchPalette(host.search);
  const [isSearching, setIsSearching] = useState(false);
  // Once the palette has loaded it stays mounted, so closing it can animate.
  const openSearch = useCallback(() => {
    preload();
    setIsSearching(true);
  }, [preload]);
  // The menu stays open for the page it was opened on, so a link inside it closes it by moving on.
  const [menuPath, setMenuPath] = useState<string | undefined>(undefined);
  const path = host.pathname;
  useSearchShortcut(openSearch, isSearching, search);
  const placed = placeLinks(links, path);
  useSettledFragment();
  useFocusOnMove(path);
  // Marks the page once its frame and the parts hydrated after it have handlers, so a test (or a
  // script) that acts on the prerendered HTML waits for this instead of pointing at a control
  // that does nothing yet. The parts: the frame, the page, and the sidebar's list, banner and footer.
  const parts =
    2 +
    (navigation === undefined
      ? 0
      : 1 + (navigation.banner === undefined ? 0 : 1) + (navigation.footer === undefined ? 0 : 1));
  const ready = useRef(new Set<string>());
  const readyPart = useCallback(
    (part: string) => {
      ready.current.add(part);
      if (ready.current.size >= parts) {
        document.documentElement.setAttribute("data-hydrated", "true");
      }
    },
    [parts],
  );
  const frameReady = useCallback(() => readyPart("frame"), [readyPart]);
  const pageReady = useCallback(() => readyPart("page"), [readyPart]);
  const listReady = useCallback(() => readyPart("list"), [readyPart]);
  const bannerReady = useCallback(() => readyPart("banner"), [readyPart]);
  const footerReady = useCallback(() => readyPart("footer"), [readyPart]);
  useEffect(frameReady, [frameReady]);
  // The parts hydrated later, each made once for the props it shows. A part still waiting to
  // hydrate (for code that loads apart, such as a lazy footer) that the frame's own changes (the
  // search opening, the menu) handed a new element would be drawn again from nothing, and show
  // nothing until its code came; the same element leaves it as the prerendered page has it.
  const navEntries = navigation?.entries;
  const banner = navigation?.banner;
  const footer = navigation?.footer;
  const hasNavigation = navigation !== undefined;
  const entries = useMemo(
    () => (navEntries === undefined ? undefined : <NavEntries entries={navEntries} />),
    [navEntries],
  );
  const menuBanner = useMemo(() => <Later>{banner}</Later>, [banner]);
  const menuFooter = useMemo(() => <Later>{footer}</Later>, [footer]);
  const sideBanner = useMemo(
    () => (banner === undefined ? undefined : <Later onReady={bannerReady}>{banner}</Later>),
    [banner, bannerReady],
  );
  const sideFooter = useMemo(
    () => (footer === undefined ? undefined : <Later onReady={footerReady}>{footer}</Later>),
    [footer, footerReady],
  );
  const sideList = useMemo(
    () => <Later onReady={listReady}>{entries}</Later>,
    [entries, listReady],
  );
  const body = useMemo(() => <Later onReady={pageReady}>{children}</Later>, [children, pageReady]);
  const searchEnabled = search.enabled !== false;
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
              <>
                <HStack xstyle={styles.links}>
                  {placed.nav.map((link) => (
                    <TopLink key={link.href} link={link} />
                  ))}
                </HStack>
                {navChildren}
              </>
            }
            endContent={
              <>
                {searchEnabled ? <SearchTrigger onOpen={openSearch} onIntent={preload} /> : null}
                <LanguageSwitch />
                {themeSwitch.enabled === false
                  ? null
                  : (themeSwitch.component ?? (
                      <ThemeToggle transition={themeSwitch.transition === true} />
                    ))}
                {themeSwitch.hotKey === undefined || themeSwitch.hotKey === false ? null : (
                  <ThemeHotKey
                    hotKey={themeSwitch.hotKey}
                    transition={themeSwitch.transition === true}
                  />
                )}
                {actions}
                <NavMenu
                  isOpen={menuPath === path}
                  onOpenChange={(isOpen) => setMenuPath(isOpen ? path : undefined)}
                  links={placed.menu}
                >
                  {hasNavigation ? (
                    <>
                      {menuBanner}
                      {entries}
                      {menuFooter}
                    </>
                  ) : undefined}
                </NavMenu>
              </>
            }
          />
        }
        sideNav={
          navigation === undefined ? undefined : (
            <SideNav
              aria-label={navigation.label}
              xstyle={styles.sideNav}
              topContent={sideBanner}
              footer={sideFooter}
            >
              {sideList}
            </SideNav>
          )
        }
      >
        {body}
      </AppShell>
      {Palette === undefined ? null : (
        <Palette isOpen={isSearching} onOpenChange={setIsSearching} />
      )}
    </>
  );
};
