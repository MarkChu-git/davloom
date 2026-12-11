import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { Popover } from "@astryxdesign/core/Popover";
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { useEngineT } from "../i18n/context";
import type { ResolvedTopLink } from "./links";
import { NavLinkRow } from "./nav";

const NARROW = "@media (max-width: 760px)";

const styles = stylex.create({
  // The menu belongs to phones: from this width the sidebar and the top bar links are in view.
  only: { display: { default: "none", [NARROW]: "inline-flex" } },
  glyph: { display: "block", overflow: "visible" },
  bar: {
    transformOrigin: "center",
    transformBox: "fill-box",
    transitionProperty: "transform, opacity",
    transitionDuration: "250ms",
    transitionTimingFunction: "ease",
    "@media (prefers-reduced-motion: reduce)": { transitionDuration: "0s" },
  },
  top: { transform: "translateY(0) rotate(0deg)" },
  topOpen: { transform: "translateY(6px) rotate(45deg)" },
  middle: { opacity: 1 },
  middleOpen: { opacity: 0, transform: "scaleX(0.2)" },
  bottom: { transform: "translateY(0) rotate(0deg)" },
  bottomOpen: { transform: "translateY(-6px) rotate(-45deg)" },
  panel: { maxHeight: "min(32rem, calc(100dvh - 5rem))", overflowY: "auto" },
});

/** The three bars of the menu button, turning into a cross while the menu is open. */
const MenuGlyph = ({ isOpen }: { isOpen: boolean }) => (
  <svg
    viewBox="0 0 18 18"
    width={18}
    height={18}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    aria-hidden="true"
    {...stylex.props(styles.glyph)}
  >
    <path d="M3 3.5h12" {...stylex.props(styles.bar, isOpen ? styles.topOpen : styles.top)} />
    <path d="M3 9h12" {...stylex.props(styles.bar, isOpen ? styles.middleOpen : styles.middle)} />
    <path
      d="M3 14.5h12"
      {...stylex.props(styles.bar, isOpen ? styles.bottomOpen : styles.bottom)}
    />
  </svg>
);

/**
 * The navigation of a phone: a card that grows out of the menu button and floats over the page,
 * clear of the screen edges. It holds the links of the top bar and then the sidebar's sections.
 */
export const NavMenu = ({
  isOpen,
  onOpenChange,
  links,
  children,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  links: readonly ResolvedTopLink[];
  children?: ReactNode;
}) => {
  const t = useEngineT();
  return (
    <Popover
      label={t("nav.menu")}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="below"
      alignment="end"
      padding={2}
      width="min(22rem, calc(100vw - 1.5rem))"
      hasCloseButton={false}
      hasAutoFocus={false}
      xstyle={styles.panel}
      content={
        // A link to the page that is open moves nowhere, so the page's address cannot close the
        // menu then: following any link in it does.
        <nav
          aria-label={t("nav.site")}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest("a[href]") !== null) {
              onOpenChange(false);
            }
          }}
        >
          {links.map((link) => (
            <NavLinkRow
              key={link.href}
              label={link.label}
              href={link.href}
              isSelected={link.isSelected}
              icon={link.icon}
              external={link.external}
            />
          ))}
          {children === undefined ? null : (
            <>
              <Divider />
              {children}
            </>
          )}
        </nav>
      }
    >
      <Button
        label={isOpen ? t("nav.close") : t("nav.open")}
        variant="ghost"
        size="sm"
        isIconOnly
        xstyle={styles.only}
        icon={<MenuGlyph isOpen={isOpen} />}
      />
    </Popover>
  );
};
