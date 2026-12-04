/** The pure math and state of the SpotlightCard effect: no DOM, so tables and models can test it. */

export type Point = { readonly x: number; readonly y: number };
export type Rect = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

/** What changes from frame to frame. `x` and `y` are in the card's own coordinates. */
export type Frame = {
  readonly x: number;
  readonly y: number;
  /** 0 (dark) to 1 (fully lit). */
  readonly presence: number;
  /** 0 (at rest) to 1 (fully pressed). */
  readonly flare: number;
};

export type Tuning = {
  /** How far outside the card's box the pointer still lights it, in px. */
  readonly proximity: number;
  /** 0 follows the pointer exactly; closer to 1 lags more. */
  readonly smoothing: number;
};

export type StepInput = {
  readonly rect: Rect;
  /** The pointer in viewport coordinates, or null when it is not on the page. */
  readonly pointer: Point | null;
  /** The center of the focus-visible element in viewport coordinates, or null. */
  readonly focus: Point | null;
  readonly pressed: boolean;
  readonly reduced: boolean;
};

export const FADE_IN_MS = 100;
export const FADE_OUT_MS = 320;
export const FLARE_IN_MS = 90;
export const FLARE_OUT_MS = 280;
/** The length of the frame that `smoothing` is measured against. */
export const REFERENCE_FRAME_MS = 1000 / 60;
/** An eased position this close to its target counts as arrived. */
export const SETTLE_DISTANCE = 0.05;
/** The edge light is smaller than the fill light by this factor. */
export const EDGE_RADIUS_RATIO = 0.6;

export const INITIAL_FRAME: Frame = { x: 0, y: 0, presence: 0, flare: 0 };

export const clamp01 = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** The distance from a point to a box; 0 inside it. */
export const distanceToRect = (point: Point, rect: Rect): number => {
  const dx = Math.max(rect.left - point.x, 0, point.x - (rect.left + rect.width));
  const dy = Math.max(rect.top - point.y, 0, point.y - (rect.top + rect.height));
  return Math.hypot(dx, dy);
};

/** 1 inside the box, falling off quadratically to 0 at `proximity` px outside it. */
export const proximityStrength = (point: Point, rect: Rect, proximity: number): number => {
  const distance = distanceToRect(point, rect);
  if (distance === 0) return 1;
  if (!(proximity > 0) || distance >= proximity) return 0;
  const left = 1 - distance / proximity;
  return left * left;
};

/** Moves `current` toward `target` in a straight line that takes `riseMs` up or `fallMs` down. */
export const approach = (
  current: number,
  target: number,
  dtMs: number,
  riseMs: number,
  fallMs: number,
): number => {
  if (current === target) return current;
  const rising = target > current;
  const duration = rising ? riseMs : fallMs;
  if (!(duration > 0)) return target;
  const step = Math.max(0, dtMs) / duration;
  return rising ? Math.min(target, current + step) : Math.max(target, current - step);
};

/**
 * Exponential smoothing that does not depend on the frame rate: after one reference frame
 * (1/60 s) the remaining distance is `smoothing` times what it was. 0 is an exact follow.
 */
export const easeToward = (
  current: number,
  target: number,
  smoothing: number,
  dtMs: number,
): number => {
  const retained = Math.min(0.99, clamp01(smoothing));
  if (retained === 0) return target;
  const next = target + (current - target) * retained ** (Math.max(0, dtMs) / REFERENCE_FRAME_MS);
  return Math.abs(next - target) < SETTLE_DISTANCE ? target : next;
};

/** How much bigger the light is while pressed: up to 20%. */
export const flareScale = (flare: number): number => 1 + 0.2 * clamp01(flare);
/** How much brighter the light is while pressed: up to 70%. */
export const flareBrightness = (flare: number): number => 1 + 0.7 * clamp01(flare);

/**
 * One frame of the effect. Presence follows how near the pointer is (or is 1 while a focus-visible
 * element holds the light); the light starts at the pointer when it appears, then eases after it.
 * `active` is false once nothing more will change until the next event.
 */
export const stepFrame = (
  previous: Frame,
  input: StepInput,
  dtMs: number,
  tuning: Tuning,
): { readonly next: Frame; readonly active: boolean } => {
  const source = input.focus ?? input.pointer;
  const goal: Point | null = source
    ? { x: source.x - input.rect.left, y: source.y - input.rect.top }
    : null;
  const targetPresence = input.focus
    ? 1
    : input.pointer
      ? proximityStrength(input.pointer, input.rect, tuning.proximity)
      : 0;
  const presence = input.reduced
    ? targetPresence
    : approach(previous.presence, targetPresence, dtMs, FADE_IN_MS, FADE_OUT_MS);
  const targetFlare = input.pressed ? 1 : 0;
  const flare = input.reduced
    ? targetFlare
    : approach(previous.flare, targetFlare, dtMs, FLARE_IN_MS, FLARE_OUT_MS);

  let x = previous.x;
  let y = previous.y;
  let travelling = false;
  if (goal && targetPresence > 0) {
    if (input.reduced || previous.presence === 0) {
      x = goal.x;
      y = goal.y;
    } else {
      x = easeToward(previous.x, goal.x, tuning.smoothing, dtMs);
      y = easeToward(previous.y, goal.y, tuning.smoothing, dtMs);
      travelling = x !== goal.x || y !== goal.y;
    }
  }
  const active = presence !== targetPresence || flare !== targetFlare || travelling;
  return { next: { x, y, presence, flare }, active };
};

export type Look = {
  /** The light's radius in px, before the flare. */
  readonly size: number;
  readonly intensity: number;
  readonly borderGlow: number;
};

export type Paint = {
  readonly x: number;
  readonly y: number;
  readonly fillRadius: number;
  readonly fillOpacity: number;
  readonly edgeRadius: number;
  readonly edgeOpacity: number;
};

const round = (value: number, places: number): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

/** The numbers the layers show for a frame. */
export const paintFrame = (frame: Frame, look: Look): Paint => {
  const scale = flareScale(frame.flare);
  const brightness = flareBrightness(frame.flare);
  const size = Math.max(0, look.size);
  return {
    x: round(frame.x, 2),
    y: round(frame.y, 2),
    fillRadius: round(size * scale, 2),
    fillOpacity: round(clamp01(frame.presence * clamp01(look.intensity) * brightness), 4),
    edgeRadius: round(size * EDGE_RADIUS_RATIO * scale, 2),
    edgeOpacity: round(clamp01(frame.presence * clamp01(look.borderGlow) * brightness), 4),
  };
};

/**
 * The color stops of a light that fades to nothing: solid at the middle, then a smoothstep falloff
 * with no kink where it ends. `softness` 1 starts the falloff at the center; 0 keeps the inner 60%
 * solid, and the edge still fades out rather than ending hard.
 */
export const falloffStops = (color: string, softness: number, steps = 9): string => {
  const core = (1 - clamp01(softness)) * 0.6;
  const stops: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = t <= core ? 0 : (t - core) / (1 - core);
    const alpha = 1 - u * u * (3 - 2 * u);
    stops.push(
      `color-mix(in srgb, ${color} ${round(alpha * 100, 1)}%, transparent) ${round(t * 100, 1)}%`,
    );
  }
  return stops.join(", ");
};

/** A radial light centered on `--sl-x`/`--sl-y`-style variables that the effect updates. */
export const lightGradient = (
  color: string,
  softness: number,
  vars: { readonly x: string; readonly y: string; readonly radius: string },
  fallbackRadius: number,
): string =>
  `radial-gradient(circle var(${vars.radius}, ${fallbackRadius}px) at var(${vars.x}, 50%) var(${vars.y}, 50%), ${falloffStops(color, softness)})`;
