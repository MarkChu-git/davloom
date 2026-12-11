import { Button } from "@astryxdesign/core/Button";
import * as stylex from "@stylexjs/stylex";
import { useSyncExternalStore } from "react";
import { useEngineT } from "../i18n/context";
import { prerenderedMode } from "./appearance";
import { useDocsChrome } from "./host";
import { changeMode } from "./changeMode";

const DARK = "@media (prefers-color-scheme: dark)";
// <html data-theme> is what the page shows: the script in <head> sets it before the first paint
// from the stored mode, which beats the browser's. So each `auto` style below follows the
// attribute first and the browser only where the attribute is absent: light, dark where the page
// says dark, and under a dark browser dark unless the page says light. The first paint then shows
// the glyph of the page's mode, not of the browser's, with nothing to animate later.
const PAGE_DARK = ':is([data-theme="dark"] *)';
const PAGE_LIGHT = ':where([data-theme="light"] *)';

// The sun and the moon are one picture: the sun's rays grow and spin out as the moon's bite slides
// in. Each look is a style, so the prerendered HTML already shows the right one for a visitor who
// chose no mode: the browser's scheme picks it with no script.
const styles = stylex.create({
  glyph: { display: "block", overflow: "visible" },
  turn: {
    transitionProperty: "transform",
    transitionDuration: "500ms",
    transitionTimingFunction: "cubic-bezier(0.34, 1.56, 0.64, 1)",
    transformOrigin: "center",
    transformBox: "fill-box",
    "@media (prefers-reduced-motion: reduce)": { transitionDuration: "0s" },
  },
  fade: {
    transitionProperty: "opacity, transform",
    transitionDuration: "350ms",
    transitionTimingFunction: "ease",
    transformOrigin: "center",
    transformBox: "fill-box",
    "@media (prefers-reduced-motion: reduce)": { transitionDuration: "0s" },
  },
  bodyLight: { transform: "scale(1)" },
  bodyDark: { transform: "scale(1.7)" },
  bodyAuto: {
    transform: {
      default: "scale(1)",
      [PAGE_DARK]: "scale(1.7)",
      [DARK]: { default: "scale(1.7)", [PAGE_LIGHT]: "scale(1)" },
    },
  },
  raysLight: { opacity: 1, transform: "rotate(0deg) scale(1)" },
  raysDark: { opacity: 0, transform: "rotate(90deg) scale(0.4)" },
  raysAuto: {
    opacity: { default: 1, [PAGE_DARK]: 0, [DARK]: { default: 0, [PAGE_LIGHT]: 1 } },
    transform: {
      default: "rotate(0deg) scale(1)",
      [PAGE_DARK]: "rotate(90deg) scale(0.4)",
      [DARK]: { default: "rotate(90deg) scale(0.4)", [PAGE_LIGHT]: "rotate(0deg) scale(1)" },
    },
  },
  biteLight: { transform: "translate(26px, -26px)" },
  biteDark: { transform: "translate(0px, 0px)" },
  biteAuto: {
    transform: {
      default: "translate(26px, -26px)",
      [PAGE_DARK]: "translate(0px, 0px)",
      [DARK]: { default: "translate(0px, 0px)", [PAGE_LIGHT]: "translate(26px, -26px)" },
    },
  },
});

type Look = "light" | "dark" | "auto";

const lookOf = (mode: "light" | "dark" | "system"): Look => (mode === "system" ? "auto" : mode);

const BODY = { light: styles.bodyLight, dark: styles.bodyDark, auto: styles.bodyAuto } as const;
const RAYS = { light: styles.raysLight, dark: styles.raysDark, auto: styles.raysAuto } as const;
const BITE = { light: styles.biteLight, dark: styles.biteDark, auto: styles.biteAuto } as const;

const RAY_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/** The animated sun and moon. `look` is the mode in use, or "auto" while the browser decides. */
const ThemeGlyph = ({ look }: { look: Look }) => (
  <svg
    viewBox="0 0 24 24"
    width={18}
    height={18}
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...stylex.props(styles.glyph)}
  >
    <defs>
      {/* The id is part of the pages the site already serves; it is not renamed with the engine. */}
      <mask
        id="davloom-theme-bite"
        maskUnits="userSpaceOnUse"
        x="-24"
        y="-24"
        width="72"
        height="72"
      >
        <rect x="-24" y="-24" width="72" height="72" fill="white" />
        <circle cx="17" cy="8" r="6" fill="black" {...stylex.props(styles.turn, BITE[look])} />
      </mask>
    </defs>
    <g {...stylex.props(styles.fade, RAYS[look])}>
      {RAY_ANGLES.map((angle) => (
        <path key={angle} d="M12 2v2" transform={`rotate(${angle} 12 12)`} />
      ))}
    </g>
    <circle
      cx="12"
      cy="12"
      r="4"
      fill="currentColor"
      mask="url(#davloom-theme-bite)"
      {...stylex.props(styles.turn, BODY[look])}
    />
  </svg>
);

/**
 * One button on every screen width: it flips the page between light and dark, from whichever one
 * the page shows now. With no mode chosen that is the browser's.
 */
export const ThemeToggle = ({ transition = false }: { transition?: boolean }) => {
  const t = useEngineT();
  const { appearance } = useDocsChrome();
  const mode = useSyncExternalStore(appearance.subscribe, appearance.getMode, prerenderedMode);
  const flip = () => {
    const showsDark =
      mode === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
        : mode === "dark";
    changeMode(appearance, showsDark ? "light" : "dark", transition);
  };
  return (
    <Button
      label={t("theme.toggle")}
      tooltip={t("theme.toggle")}
      variant="ghost"
      size="sm"
      isIconOnly
      icon={<ThemeGlyph look={lookOf(mode)} />}
      onClick={flip}
    />
  );
};
