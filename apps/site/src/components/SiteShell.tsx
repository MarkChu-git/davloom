import { Button } from "@astryxdesign/core/Button";
import { DocsShell, type DocsNavigation, type DocsTopLink } from "@davloom/docs-engine/chrome";
import { LoomMark } from "@davloom/ui";
import type { ReactNode } from "react";
import { REPOSITORY_URL } from "../content/nav";
import { useT } from "../i18n/context";
import { withLocale } from "../i18n/locale";
import { GithubMark } from "./GithubMark";
import { SiteChrome } from "./SiteChrome";

/**
 * The frame of every page: the engine's top bar and sidebar, with this site's name, links and
 * link to its source code. The landing page passes no sidebar.
 */
export const SiteShell = ({
  children,
  navigation,
  section,
}: {
  children: ReactNode;
  /** The sections of the sidebar a page of the documentation or of the API reference passes. */
  navigation?: DocsNavigation;
  section: "home" | "docs" | "reference";
}) => {
  const t = useT();
  const { locale } = t;
  const links: readonly DocsTopLink[] = [
    { label: t("nav.docs"), href: withLocale("/docs", locale), isSelected: section === "docs" },
    {
      label: t("nav.api"),
      href: withLocale("/reference", locale),
      isSelected: section === "reference",
    },
    { label: t("nav.quickstart"), href: withLocale("/docs/quickstart", locale), isSelected: false },
  ];
  return (
    <SiteChrome>
      <DocsShell
        brand={{ name: t("brand.name"), href: withLocale("/", locale), logo: <LoomMark /> }}
        links={links}
        navigation={navigation}
        actions={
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
        }
      >
        {children}
      </DocsShell>
    </SiteChrome>
  );
};
