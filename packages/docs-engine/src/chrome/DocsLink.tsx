import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { useDocsNavigate } from "./host";

/** A path that names a file (`/docs/quickstart.md`, `/llms.txt`) and not a page the host routes. */
const isFile = (href: string): boolean =>
  (href.split(/[?#]/)[0] ?? "").split("/").at(-1)?.includes(".") === true;

const opensElsewhere = (event: MouseEvent<HTMLAnchorElement>): boolean =>
  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

/**
 * The link Astryx's components render through: the host gives it to Astryx's `LinkProvider`
 * (`<LinkProvider component={DocsLink}>`) once, above the page. A plain click on a path of the
 * site goes through the host's `navigate` instead of reloading the page; new-tab clicks, other
 * targets, files and external addresses keep the browser's own behavior. It needs
 * `DocsNavigationProvider` or `DocsChromeProvider` above it.
 */
export const DocsLink = ({
  href,
  onClick,
  target,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement>) => {
  const navigate = useDocsNavigate();
  return (
    <a
      {...props}
      href={href}
      target={target}
      onClick={(event) => {
        onClick?.(event);
        // A file is the browser's to load: the host's router has no page for it and would show its
        // page for an address that does not exist.
        const isInSite = href?.startsWith("/") === true && !href.startsWith("//") && !isFile(href);
        if (event.defaultPrevented || !isInSite || target !== undefined || opensElsewhere(event)) {
          return;
        }
        event.preventDefault();
        void navigate(href);
      }}
    />
  );
};
