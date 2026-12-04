import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Kbd } from "@astryxdesign/core/Kbd";
import { HStack } from "@astryxdesign/core/Layout";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { SideNav, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { LoomMark } from "@davloom/ui";
import * as stylex from "@stylexjs/stylex";
import { Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { DOC_GROUPS, REPOSITORY_URL, docPath, type DocPage } from "../content/nav";
import { setAppearanceMode, useAppearanceMode, type AppearanceMode } from "./appearance";
import { GithubMark } from "./GithubMark";
import { SearchPalette } from "./SearchPalette";

// The top bar of a phone has room for the search and little else: the color mode, the shortcut
// hint and the GitHub link are for wider screens, and the menu button of the sidebar keeps its place.
const NARROW = "@media (max-width: 760px)";

// A component's own `display` is set by its own style, and a `display: null` here would clear it,
// so each group of controls sits in a stack (a flex box) that this shows or hides as a whole.
const styles = stylex.create({
  onlyWide: { display: { default: "flex", [NARROW]: "none" } },
  onlyNarrow: { display: { default: "none", [NARROW]: "flex" } },
});

const isMode = (value: string): value is AppearanceMode =>
  value === "light" || value === "dark" || value === "system";

const AppearanceSwitch = () => (
  <SegmentedControl
    label="Color mode"
    size="sm"
    value={useAppearanceMode()}
    onChange={(mode) => {
      if (isMode(mode)) setAppearanceMode(mode);
    }}
  >
    <SegmentedControlItem value="light" label="Light" />
    <SegmentedControlItem value="dark" label="Dark" />
    <SegmentedControlItem value="system" label="System" />
  </SegmentedControl>
);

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

const DocsSideNav = ({ current }: { current: DocPage | undefined }) => (
  <SideNav aria-label="Documentation">
    {DOC_GROUPS.map((group) => (
      <SideNavSection key={group.title} title={group.title}>
        {group.pages.map((page) => (
          <SideNavItem
            key={page.file}
            label={page.label}
            href={docPath(page)}
            isSelected={page.file === current?.file}
          />
        ))}
      </SideNavSection>
    ))}
  </SideNav>
);

/**
 * The frame of every page: the top bar with the search and the color mode, and, on a page of the
 * documentation, the sidebar. The landing page passes no `current` and shows no sidebar.
 */
export const SiteShell = ({
  children,
  withSidebar,
  current,
  section,
}: {
  children: ReactNode;
  withSidebar: boolean;
  current?: DocPage | undefined;
  section: "home" | "docs";
}) => {
  const [isSearching, setIsSearching] = useState(false);
  useSearchShortcut(() => setIsSearching(true));
  return (
    <>
      <AppShell
        height="auto"
        variant="surface"
        topNav={
          <TopNav
            label="Davloom"
            heading={<TopNavHeading logo={<LoomMark />} heading="Davloom" headingHref="/" />}
            startContent={
              <>
                <TopNavItem label="Docs" href="/docs" isSelected={section === "docs"} />
                <TopNavItem label="Quickstart" href="/docs/quickstart" />
              </>
            }
            endContent={
              <>
                <HStack xstyle={styles.onlyWide}>
                  <Button
                    label="Search"
                    variant="secondary"
                    size="sm"
                    icon={<Search size={16} aria-hidden />}
                    endContent={<Kbd keys="mod+k" />}
                    onClick={() => setIsSearching(true)}
                  />
                </HStack>
                <HStack xstyle={styles.onlyNarrow}>
                  <Button
                    label="Search"
                    variant="secondary"
                    size="sm"
                    isIconOnly
                    icon={<Search size={16} aria-hidden />}
                    onClick={() => setIsSearching(true)}
                  />
                </HStack>
                <HStack xstyle={styles.onlyWide}>
                  <AppearanceSwitch />
                </HStack>
                <HStack xstyle={styles.onlyWide}>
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
                </HStack>
              </>
            }
          />
        }
        sideNav={withSidebar ? <DocsSideNav current={current} /> : undefined}
      >
        {children}
      </AppShell>
      <SearchPalette isOpen={isSearching} onOpenChange={setIsSearching} />
    </>
  );
};
