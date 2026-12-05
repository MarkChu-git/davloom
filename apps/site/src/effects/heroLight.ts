/**
 * The pure parts of the HeroLight effect: color parsing, buffer sizing, easing, the scene's state
 * and its step, and the shader sources. Nothing here touches the DOM, so tables and models can
 * test it.
 */

export type Rgb = readonly [number, number, number];
export type Scheme = "light" | "dark";

/** The light of the dark page. */
export const DEFAULT_COLOR = "#f2f4ff";
/** What an unparsable color becomes. */
export const WHITE: Rgb = [1, 1, 1];

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/;
const CHANNEL = /^([+-]?(?:\d+\.?\d*|\.\d+))(%?)$/;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

const parseChannel = (text: string): number | null => {
  const match = CHANNEL.exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  return match[2] === "%" ? clamp(value / 100, 0, 1) : clamp(value / 255, 0, 1);
};

/**
 * A CSS color as three channels from 0 to 1. Accepts `#rgb`, `#rrggbb`, and `rgb()`/`rgba()` with
 * commas or spaces, numbers or percentages; the alpha is ignored. Anything else is white.
 */
export const parseColor = (input: string): Rgb => {
  const text = input.trim().toLowerCase();
  const hex = HEX.exec(text);
  if (hex) {
    const digits = hex[1] ?? "";
    const full =
      digits.length === 3
        ? digits
            .split("")
            .map((digit) => digit + digit)
            .join("")
        : digits;
    const value = Number.parseInt(full, 16);
    return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
  }
  const functional = /^rgba?\((.*)\)$/.exec(text);
  if (!functional) return WHITE;
  const parts = (functional[1] ?? "").split(/[\s,/]+/).filter((part) => part !== "");
  if (parts.length !== 3 && parts.length !== 4) return WHITE;
  const [red, green, blue] = parts.slice(0, 3).map(parseChannel);
  const alpha = parts[3];
  if (alpha !== undefined && CHANNEL.exec(alpha) === null) return WHITE;
  if (typeof red !== "number" || typeof green !== "number" || typeof blue !== "number") {
    return WHITE;
  }
  return [red, green, blue];
};

/** The most pixels the canvas buffer may hold. */
export const MAX_PIXELS = 2_400_000;
export const MAX_DPR = 2;

export type BufferSize = { readonly width: number; readonly height: number };

/** The canvas buffer for a box: the device pixel ratio capped, then scaled down to the budget. */
export const bufferSize = (cssWidth: number, cssHeight: number, dpr: number): BufferSize => {
  if (!(cssWidth > 0) || !(cssHeight > 0) || !Number.isFinite(cssWidth + cssHeight)) {
    return { width: 0, height: 0 };
  }
  const ratio = Number.isFinite(dpr) && dpr > 0 ? Math.min(dpr, MAX_DPR) : 1;
  let width = cssWidth * ratio;
  let height = cssHeight * ratio;
  if (width * height > MAX_PIXELS) {
    const shrink = Math.sqrt(MAX_PIXELS / (width * height));
    width *= shrink;
    height *= shrink;
  }
  return { width: Math.max(1, Math.floor(width)), height: Math.max(1, Math.floor(height)) };
};

/** The light sits this far above the box's top edge, in box heights, at its horizontal center. */
export const SOURCE_RISE = 0.2;

/** The source in pixels of a box of the given size, measured from its top left corner. */
export const sourcePosition = (width: number, height: number) => ({
  x: width / 2,
  y: -SOURCE_RISE * height,
});

export const INTRO_SECONDS = 1.8;
export const RIPPLE_SECONDS = 2;
export const MAX_RIPPLES = 4;
export const SHADOW_IN_SECONDS = 0.25;
export const SHADOW_OUT_SECONDS = 0.5;
/** The time constant of the cone's lean toward the pointer. */
export const AIM_SECONDS = 0.2;
/** The cone's lean toward a pointer at the very edge of the box, in radians. */
export const MAX_LEAN = 0.12;
export const REDUCED_DRIFT = 0.35;
/** The longest step of one frame, so a returning tab does not jump. */
export const MAX_STEP = 0.05;
/** The step of the first frame after a start or a pause. */
export const FIRST_STEP = 1 / 60;

/** 0 to 1, fast at first and settling softly: the intro's curve. */
export const easeOutCubic = (t: number): number => {
  const x = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  return 1 - (1 - x) ** 3;
};

/** How far the intro has revealed the light, 0 to 1, after `elapsed` seconds. */
export const introReveal = (elapsed: number): number => easeOutCubic(elapsed / INTRO_SECONDS);

/** Exponential easing of `current` toward `target`, independent of the frame rate. */
export const easeAim = (current: number, target: number, dt: number): number =>
  target + (current - target) * Math.exp(-Math.max(0, dt) / AIM_SECONDS);

/** Moves the shadow's strength toward 0 or 1 in a straight line: 0.25 s in, 0.5 s out. */
export const approachShadow = (current: number, target: number, dt: number): number => {
  const step = Math.max(0, dt);
  return target > current
    ? Math.min(target, current + step / SHADOW_IN_SECONDS)
    : Math.max(target, current - step / SHADOW_OUT_SECONDS);
};

/** The seconds since the last frame, at most `MAX_STEP`; the first frame has no earlier one. */
export const frameDelta = (previousMs: number | null, nowMs: number): number =>
  previousMs === null ? FIRST_STEP : clamp((nowMs - previousMs) / 1000, 0, MAX_STEP);

/** The drift runs at 35% of its speed for a visitor who asked for less motion; it never stops. */
export const driftRate = (reduced: boolean): number => (reduced ? REDUCED_DRIFT : 1);

/** The page's scheme: the inline `color-scheme`, then `data-theme`, then the media query. */
const named = (value: string | null | undefined): Scheme | null => {
  const text = value?.trim().toLowerCase();
  return text === "light" || text === "dark" ? text : null;
};

export const resolveScheme = (
  inlineScheme: string | null | undefined,
  dataTheme: string | null | undefined,
  prefersDark: boolean,
): Scheme => named(inlineScheme) ?? named(dataTheme) ?? (prefersDark ? "dark" : "light");

export type Pointer = {
  /** Position in the box, 0 to 1 across and down. Meaningful only while `inside`. */
  readonly x: number;
  readonly y: number;
  readonly inside: boolean;
};

export type BoxRect = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
};

/** Where a viewport point lies in a box. */
export const locatePointer = (clientX: number, clientY: number, rect: BoxRect): Pointer => {
  if (!(rect.width > 0) || !(rect.height > 0)) return { x: 0.5, y: 0.5, inside: false };
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
  return { x, y, inside: x >= 0 && x <= 1 && y >= 0 && y <= 1 };
};

/** The lean, in radians, the cone aims for: toward a pointer inside the box, else straight down. */
export const aimTarget = (pointer: Pointer | null): number =>
  pointer?.inside ? clamp((pointer.x - 0.5) * 2, -1, 1) * MAX_LEAN : 0;

/** What changes from frame to frame. Times are in seconds. */
export type Scene = {
  /** Real seconds since the start: the clock of the intro and the ripples. */
  readonly clock: number;
  /** Seconds of drift: the clock scaled by the drift rate. */
  readonly drift: number;
  /** Seconds into the intro; `INTRO_SECONDS` when there is none or it is over. */
  readonly intro: number;
  /** The lean in radians. */
  readonly aim: number;
  /** The shadow's strength, 0 to 1. */
  readonly shadow: number;
  /** The clock time each live ripple started at, oldest first. */
  readonly ripples: readonly number[];
};

export type SceneInput = {
  readonly dt: number;
  readonly aimTarget: number;
  /** Whether the pointer is inside the box. */
  readonly shadowWanted: boolean;
};

export const initialScene = (reduced: boolean): Scene => ({
  clock: 0,
  drift: 0,
  intro: reduced ? INTRO_SECONDS : 0,
  aim: 0,
  shadow: 0,
  ripples: [],
});

/** One frame. Under reduced motion there is no intro and no shadow, and the drift is slower. */
export const stepScene = (scene: Scene, input: SceneInput, reduced: boolean): Scene => {
  const dt = clamp(Number.isFinite(input.dt) ? input.dt : 0, 0, MAX_STEP);
  const clock = scene.clock + dt;
  return {
    clock,
    drift: scene.drift + dt * driftRate(reduced),
    intro: Math.min(INTRO_SECONDS, scene.intro + dt),
    aim: easeAim(scene.aim, input.aimTarget, dt),
    shadow: approachShadow(scene.shadow, reduced || !input.shadowWanted ? 0 : 1, dt),
    ripples: scene.ripples.filter((start) => clock - start < RIPPLE_SECONDS),
  };
};

/** Starts a ripple now. At most `MAX_RIPPLES` run at once; the oldest is replaced. There are none under reduced motion. */
export const startRipple = (scene: Scene, reduced: boolean): Scene => {
  if (reduced) return scene;
  const kept = scene.ripples.slice(-(MAX_RIPPLES - 1));
  return { ...scene, ripples: [...kept, scene.clock] };
};

/** For each ripple slot, how far its ring has travelled, 0 to 1; -1 where no ripple runs. */
export const rippleProgress = (scene: Scene): number[] =>
  Array.from({ length: MAX_RIPPLES }, (_, slot) => {
    const start = scene.ripples[slot];
    return start === undefined ? -1 : clamp((scene.clock - start) / RIPPLE_SECONDS, 0, 1);
  });

export const VERTEX_SHADER = `#version 300 es
in vec2 aCorner;
void main() {
  gl_Position = vec4(aCorner, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;

#define MAX_RIPPLES ${MAX_RIPPLES}

uniform vec2 uRes;
uniform vec2 uSource;
uniform vec2 uPointer;
uniform vec3 uInk;
uniform float uDark;
uniform float uTime;
uniform float uReach;
uniform float uStrength;
uniform float uReveal;
uniform float uLean;
uniform float uShadow;
uniform float uRipples[MAX_RIPPLES];

out vec4 outColor;

float hash(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float quintic(float f) {
  return f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
}

float noise1(float x) {
  float i = floor(x);
  float f = quintic(fract(x));
  return mix(hash(i), hash(i + 1.0), f);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = vec2(quintic(f.x), quintic(f.y));
  float a = hash2(i);
  float b = hash2(i + vec2(1.0, 0.0));
  float c = hash2(i + vec2(0.0, 1.0));
  float d = hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Shafts as value noise over the angle around the source: a broad octave for the wide beams,
// a middle one for their rhythm and a fine one for the thin ones, each drifting its own way.
float shaftField(float x, float t) {
  float broad = noise1(x * 0.5 + t * 0.060 + 3.1);
  float middle = noise1(x * 1.0 + t * 0.095 + 11.7);
  float fine = noise1(x * 2.6 - t * 0.140 + 5.3);
  return (broad * 0.42 + middle * 0.40 + fine * 0.26) / 1.08;
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 d = (frag - uSource) / uRes.y;
  float r = length(d);
  float t = uTime;
  float aspect = uRes.x / uRes.y;

  // The angle from straight down, leaned toward the pointer. Narrow boxes see a thin slice of the
  // cone, so the shafts get finer there to keep several in view.
  float bend = (noise1(r * 2.4 - t * 0.12 + 9.0) - 0.5) * 0.06;
  float ang = atan(d.x, d.y) - uLean + bend;
  float narrow = smoothstep(1.1, 0.4, aspect);
  float density = mix(1.0, 1.9, narrow);
  float x = ang * 8.5 * density;

  float field = shaftField(x, t);
  float edge = fwidth(field) * 0.8;
  float shaft = smoothstep(0.45 - edge, 0.72 + edge, field);

  float cone = 1.0 - smoothstep(0.30, 1.05, abs(ang));
  float reach = max(uReach, 0.05);
  float fall = pow(1.0 - smoothstep(0.04, 0.85, r / reach), 3.0);

  // Dust lanes along each shaft.
  float lanes = 0.78 + 0.44 * noise1(r * 5.0 - t * 0.35 + x * 0.7);

  // Ripples ride outward from the source and brighten the shafts as they pass.
  float wave = 0.0;
  for (int i = 0; i < MAX_RIPPLES; i++) {
    float progress = uRipples[i];
    if (progress >= 0.0) {
      float ring = progress * (reach + 0.4) + 0.1;
      float offset = (r - ring) / 0.14;
      wave += exp(-offset * offset) * pow(1.0 - progress, 1.4);
    }
  }

  float beams = shaft * cone * fall * lanes * (1.0 + 2.2 * wave);

  // A faint haze drifting inside the cone.
  vec2 q = vec2(d.x * 1.7, d.y);
  float haze = 0.50 * noise2(q * 1.9 + vec2(t * 0.040, -t * 0.030))
             + 0.30 * noise2(q * 3.9 + vec2(-t * 0.050, t * 0.020) + 7.0)
             + 0.20 * noise2(q * 8.3 + vec2(t * 0.030, t * 0.045) + 13.0);
  float fog = (0.10 + 0.90 * haze) * mix(0.5, 1.0, cone) * fall * (0.22 + 0.5 * wave);

  // The bright glow around the source.
  float glow = (exp(-r * 3.0) * 0.85 + exp(-r * 11.0) * 1.0) * mix(0.55, 1.0, cone);

  // The intro: the light grows outward from the source.
  float horizon = uReveal * (reach + 0.5);
  float intro = uReveal >= 1.0 ? 1.0 : 1.0 - smoothstep(horizon - 0.3, horizon, r);

  // The pointer's shadow: a band along the line from the source through the pointer, beyond it.
  vec2 dp = (uPointer - uSource) / uRes.y;
  float rp = length(dp);
  float dAng = atan(d.x, d.y) - atan(dp.x, dp.y);
  float spread = 0.05 / max(rp, 0.3) + 0.035;
  float shade = exp(-(dAng * dAng) / (spread * spread));
  float trail = smoothstep(rp - 0.04, rp + 0.14, r) * exp(-max(r - rp, 0.0) * 0.9);
  float block = 1.0 - 0.9 * uShadow * shade * trail;

  float light = (beams * 2.1 + fog * 1.1 + glow * 1.9) * uStrength * intro * block * mix(1.0, 0.36, narrow);
  float body = 1.0 - exp(-light * 1.15);

  // A little grain, so the soft gradients do not band.
  float grain = (hash2(gl_FragCoord.xy) - 0.5) / 255.0;

  float alpha;
  vec3 color;
  if (uDark > 0.5) {
    // Cool white, additive in look: the color is premultiplied and the alpha is lower than it.
    alpha = body * 0.6;
    color = uInk * body;
  } else {
    // Silver ink, denser where the light is strong.
    alpha = body * 0.78;
    color = uInk * alpha;
  }
  alpha = clamp(alpha + grain, 0.0, 1.0);
  color = clamp(color + vec3(grain) * step(0.001, body), 0.0, alpha);
  outColor = vec4(color, alpha);
}
`;
