import {
  colorVars,
  radiusVars,
  shadowVars,
  spacingVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, type CSSProperties, type ComponentProps } from "react";
import {
  INITIAL_FRAME,
  lightGradient,
  paintFrame,
  stepFrame,
  type Frame,
  type Look,
  type Point,
  type Tuning,
} from "./spotlight";

const styles = stylex.create({
  root: {
    position: "relative",
    display: "block",
    boxSizing: "border-box",
    isolation: "isolate",
    padding: spacingVars["--spacing-5"],
    borderRadius: radiusVars["--radius-container"],
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    backgroundColor: colorVars["--color-background-card"],
  },
  shadow: { boxShadow: shadowVars["--shadow-low"] },
  layer: {
    position: "absolute",
    inset: 0,
    pointerEvents: "none",
    borderRadius: "inherit",
  },
  light: {
    zIndex: 0,
    opacity: "var(--sl-fill-o, 0)",
  },
  content: {
    position: "relative",
    zIndex: 1,
  },
  ring: {
    zIndex: 2,
    // The border box minus a 1px padding ring: only that ring shows what the edge light paints.
    inset: -1,
    padding: 1,
    boxSizing: "border-box",
    maskImage: "linear-gradient(black 0 0), linear-gradient(black 0 0)",
    maskClip: "content-box, border-box",
    maskComposite: "exclude",
    WebkitMaskImage: "linear-gradient(black 0 0), linear-gradient(black 0 0)",
    WebkitMaskClip: "content-box, border-box",
    WebkitMaskComposite: "xor",
  },
  edge: {
    zIndex: 3,
    inset: 0,
    opacity: "var(--sl-edge-o, 0)",
  },
});

export type SpotlightCardProps = Omit<ComponentProps<"div">, "style"> & {
  /** Radius of the light, in px. */
  spotlightSize?: number;
  /** Strength of the light on the card, 0 to 1. */
  intensity?: number;
  /** Strength of the light on the border, 0 to 1. */
  borderGlow?: number;
  /** How near the pointer must come to the card's box to light it, in px. */
  proximity?: number;
  /** How much the light lags the pointer, 0 (exact) to 1. */
  smoothing?: number;
  /** How feathered the light's edge is, 0 to 1. */
  softness?: number;
  /** Layout overrides. */
  xstyle?: stylex.StyleXStyles;
  style?: CSSProperties;
  /** Whether the card has a soft shadow. */
  shadow?: boolean;
};

export const SPOTLIGHT_DEFAULTS = {
  spotlightSize: 240,
  intensity: 0.15,
  borderGlow: 0.6,
  proximity: 80,
  smoothing: 0.3,
  softness: 0.7,
} as const;

type Config = Tuning & Look;

/** The first frame after a pause has no earlier one to measure from. */
const FIRST_FRAME_MS = 1000 / 60;
/** A long gap (a hidden tab) must not make the light jump through its easing. */
const LONGEST_FRAME_MS = 100;

const centerOf = (rect: DOMRect): Point => ({
  x: rect.left + rect.width / 2,
  y: rect.top + rect.height / 2,
});

const isFocusVisible = (element: Element): boolean => {
  try {
    return element.matches(":focus-visible");
  } catch {
    // A browser without the selector never shows the keyboard light.
    return false;
  }
};

/**
 * Wires one card to the page: tracks the pointer on the window, runs an animation frame only while
 * something changes, and writes the light's position and strength as CSS custom properties.
 * Returns the function that removes everything again.
 */
export const attachSpotlight = (root: HTMLElement, getConfig: () => Config): (() => void) => {
  let frame: Frame = INITIAL_FRAME;
  let pointer: Point | null = null;
  let pressed = false;
  let focused: Element | null = null;
  let visible = true;
  let frameId = 0;
  let lastTime: number | null = null;

  const motion =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reduced = motion?.matches ?? false;

  const paint = () => {
    const values = paintFrame(frame, getConfig());
    const { style } = root;
    style.setProperty("--sl-x", `${values.x}px`);
    style.setProperty("--sl-y", `${values.y}px`);
    style.setProperty("--sl-fill-r", `${values.fillRadius}px`);
    style.setProperty("--sl-fill-o", `${values.fillOpacity}`);
    style.setProperty("--sl-edge-r", `${values.edgeRadius}px`);
    style.setProperty("--sl-edge-o", `${values.edgeOpacity}`);
  };

  const tick = (now: number) => {
    frameId = 0;
    const dt =
      lastTime === null ? FIRST_FRAME_MS : Math.min(Math.max(now - lastTime, 0), LONGEST_FRAME_MS);
    lastTime = now;
    const { next, active } = stepFrame(
      frame,
      {
        rect: root.getBoundingClientRect(),
        pointer,
        focus: focused ? centerOf(focused.getBoundingClientRect()) : null,
        pressed,
        reduced,
      },
      dt,
      getConfig(),
    );
    frame = next;
    paint();
    if (active) frameId = window.requestAnimationFrame(tick);
    else lastTime = null;
  };

  const wake = () => {
    if (frameId === 0 && visible) frameId = window.requestAnimationFrame(tick);
  };

  const onMove = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
    wake();
  };
  const onDown = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
    if (
      event.isPrimary &&
      event.button === 0 &&
      event.target instanceof Node &&
      root.contains(event.target)
    ) {
      pressed = true;
    }
    wake();
  };
  const onUp = (event: PointerEvent) => {
    pressed = false;
    // A finger lifted off the screen is no longer hovering anywhere.
    if (event.pointerType === "touch") pointer = null;
    wake();
  };
  const onOut = (event: PointerEvent) => {
    if (event.relatedTarget === null) {
      pointer = null;
      wake();
    }
  };
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    focused = target instanceof Element && isFocusVisible(target) ? target : null;
    wake();
  };
  const onFocusOut = (event: FocusEvent) => {
    const next = event.relatedTarget;
    if (!(next instanceof Node && root.contains(next))) focused = null;
    wake();
  };
  const onMotion = (event: MediaQueryListEvent) => {
    reduced = event.matches;
    wake();
  };

  const observer =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          const last = entries[entries.length - 1];
          if (!last) return;
          visible = last.isIntersecting;
          if (visible) wake();
          else {
            window.cancelAnimationFrame(frameId);
            frameId = 0;
            lastTime = null;
          }
        })
      : null;
  observer?.observe(root);

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });
  window.addEventListener("pointerup", onUp, { passive: true });
  window.addEventListener("pointercancel", onUp, { passive: true });
  window.addEventListener("pointerout", onOut, { passive: true });
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", wake, { passive: true });
  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("focusout", onFocusOut);
  motion?.addEventListener("change", onMotion);

  return () => {
    window.cancelAnimationFrame(frameId);
    frameId = 0;
    visible = false;
    observer?.disconnect();
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    window.removeEventListener("pointerout", onOut);
    window.removeEventListener("scroll", wake);
    window.removeEventListener("resize", wake);
    root.removeEventListener("focusin", onFocusIn);
    root.removeEventListener("focusout", onFocusOut);
    motion?.removeEventListener("change", onMotion);
  };
};

/**
 * A card lit by a soft light that follows the pointer (also when it is only near the card), shines
 * on the card's border, flares while pressed and sits on the focused element for keyboard users.
 */
export const SpotlightCard = ({
  children,
  className,
  style,
  xstyle,
  shadow = true,
  spotlightSize = SPOTLIGHT_DEFAULTS.spotlightSize,
  intensity = SPOTLIGHT_DEFAULTS.intensity,
  borderGlow = SPOTLIGHT_DEFAULTS.borderGlow,
  proximity = SPOTLIGHT_DEFAULTS.proximity,
  smoothing = SPOTLIGHT_DEFAULTS.smoothing,
  softness = SPOTLIGHT_DEFAULTS.softness,
  ...rest
}: SpotlightCardProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const config = useRef<Config>({
    size: spotlightSize,
    intensity,
    borderGlow,
    proximity,
    smoothing,
  });

  // The frame loop reads the latest props from the ref, so changing one never rebinds listeners.
  useEffect(() => {
    config.current = { size: spotlightSize, intensity, borderGlow, proximity, smoothing };
  }, [spotlightSize, intensity, borderGlow, proximity, smoothing]);

  useEffect(() => {
    const root = rootRef.current;
    /* istanbul ignore next -- the ref is always set once the effect runs; this only narrows the type */
    if (!root) return undefined;
    return attachSpotlight(root, () => config.current);
  }, []);

  const color = colorVars["--color-text-primary"];
  const fillVars = { x: "--sl-x", y: "--sl-y", radius: "--sl-fill-r" };
  const edgeVars = { x: "--sl-x", y: "--sl-y", radius: "--sl-edge-r" };
  const sx = stylex.props(styles.root, shadow && styles.shadow, xstyle);
  const lightStyle: CSSProperties = {
    backgroundImage: lightGradient(color, softness, fillVars, spotlightSize),
  };
  const edgeStyle: CSSProperties = {
    backgroundImage: lightGradient(color, softness, edgeVars, spotlightSize * 0.6),
  };

  return (
    <div
      {...rest}
      ref={rootRef}
      className={[sx.className, className].filter(Boolean).join(" ")}
      style={{ ...sx.style, ...style }}
    >
      <div
        aria-hidden="true"
        data-spotlight="light"
        {...stylex.props(styles.layer, styles.light)}
        style={lightStyle}
      />
      <div {...stylex.props(styles.content)}>{children}</div>
      <div aria-hidden="true" data-spotlight="ring" {...stylex.props(styles.layer, styles.ring)}>
        <div
          aria-hidden="true"
          data-spotlight="edge"
          {...stylex.props(styles.layer, styles.edge)}
          style={edgeStyle}
        />
      </div>
    </div>
  );
};
