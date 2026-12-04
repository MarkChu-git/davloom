import { colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import type { CSSProperties, ReactNode } from "react";

// The gradient is three times as wide as the text and never leaves it uncovered: at 100% its band
// sits half a text-width left of the text, at 0% half a text-width right of it. The band crosses
// the text during the first 60% of the cycle and rests outside it for the other 40%, so the pause
// between two sweeps needs no timer and no script.
const sweep = stylex.keyframes({
  "0%": { backgroundPosition: "100% 0" },
  "60%": { backgroundPosition: "0% 0" },
  "100%": { backgroundPosition: "0% 0" },
});

const CLIPS = "(background-clip: text) or (-webkit-background-clip: text)";

const styles = stylex.create({
  text: { color: colorVars["--color-text-secondary"] },
  shiny: {
    // Where background-clip: text is unsupported the plain color above stays.
    backgroundImage: {
      default: null,
      [`@supports ${CLIPS}`]:
        "linear-gradient(var(--shine-angle), var(--shine-base) 0%, var(--shine-base) calc(50% - var(--shine-half) / 3), var(--shine-light) 50%, var(--shine-base) calc(50% + var(--shine-half) / 3), var(--shine-base) 100%)",
    },
    backgroundSize: "300% 100%",
    backgroundRepeat: "no-repeat",
    backgroundClip: { default: null, [`@supports ${CLIPS}`]: "text" },
    WebkitBackgroundClip: { default: null, [`@supports ${CLIPS}`]: "text" },
    color: { default: colorVars["--color-text-secondary"], [`@supports ${CLIPS}`]: "transparent" },
    backgroundPosition: "0% 0",
    animationName: {
      default: null,
      [`@supports ${CLIPS}`]: { default: sweep, "@media (prefers-reduced-motion: reduce)": "none" },
    },
    animationDuration: "var(--shine-cycle)",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  },
  paused: { animationPlayState: { default: null, ":hover": "paused" } },
  reverse: { animationDirection: "reverse" },
});

type ShineVars = CSSProperties & Record<`--${string}`, string>;

/**
 * The CSS variables of one text: the length of a cycle, the tilt and how much of the band is
 * gradient. A softer band spreads its gradient over more of its width.
 */
export const shineVars = (
  speed: number,
  angle: number,
  width: number,
  softness: number,
): ShineVars => {
  const feather = 0.5 + Math.min(1, Math.max(0, softness));
  return {
    "--shine-cycle": `${Math.max(0.2, speed)}s`,
    "--shine-angle": `${angle}deg`,
    "--shine-half": `${Math.max(2, Math.min(50, (width / 2) * feather))}%`,
    "--shine-base": colorVars["--color-text-secondary"],
    "--shine-light": colorVars["--color-text-primary"],
  };
};

/** Inline text with a soft highlight that sweeps across it now and then. */
export const ShinyText = ({
  children,
  speed = 4,
  angle = 120,
  width = 40,
  softness = 0.8,
  direction = "left",
  pauseOnHover = false,
  disabled = false,
  as: Tag = "span",
}: {
  children: ReactNode;
  /** Seconds one cycle takes: a sweep over its first 60%, then a rest. */
  speed?: number;
  /** Tilt of the band, in degrees. */
  angle?: number;
  /** Width of the band, in percent of the text. */
  width?: number;
  /** How feathered the band's edges are, 0 to 1. */
  softness?: number;
  /** "left": the band moves left to right; "right": right to left. */
  direction?: "left" | "right";
  pauseOnHover?: boolean;
  disabled?: boolean;
  as?: "span" | "div" | "p";
}) => (
  <Tag
    {...stylex.props(
      styles.text,
      !disabled && styles.shiny,
      !disabled && pauseOnHover && styles.paused,
      !disabled && direction === "right" && styles.reverse,
    )}
    style={disabled ? undefined : shineVars(speed, angle, width, softness)}
  >
    {children}
  </Tag>
);
