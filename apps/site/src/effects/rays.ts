// The math and the shader of LightRays, kept free of the DOM and of WebGL so tables can test it.

export type RayOrigin =
  | "top-center"
  | "top-left"
  | "top-right"
  | "left"
  | "right"
  | "bottom-center";

export type Vec2 = readonly [number, number];
export type Rgb = readonly [number, number, number];

export const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

const mix = (a: number, b: number, amount: number): number => a + (b - a) * amount;

/** The fan leans by at most this much toward the pointer: 12 degrees. */
export const MAX_LEAN = (12 * Math.PI) / 180;

/** The pointer's lean eases with this time constant, in milliseconds. */
export const POINTER_TAU_MS = 250;

/** The haze around the source moves at most this far (in box heights) with the lean. */
export const HAZE_SHIFT = 0.05;

/** The animation time of the one frame that reduced motion draws, in seconds. */
export const STATIC_TIME = 4.2;

/** A frame is drawn at most every 24 ms, which is about 40 frames a second. */
export const FRAME_INTERVAL_MS = 24;

/** A gap longer than this (a hidden tab, a scroll away) does not make the pattern jump. */
const MAX_STEP_MS = 100;

/** The device pixel ratio is capped here: the rays are soft, and a pixel costs a shader run. */
export const MAX_DPR = 1.5;

interface Geometry {
  /** Where the source sits, in box fractions (y grows downward); a little outside the box. */
  readonly source: Vec2;
  /** The direction the rays travel, a unit vector. */
  readonly axis: Vec2;
  /** The same direction as a CSS conic-gradient angle (0 is up, clockwise). */
  readonly conicDeg: number;
}

export const ORIGINS: Readonly<Record<RayOrigin, Geometry>> = {
  "top-center": { source: [0.5, -0.12], axis: [0, 1], conicDeg: 180 },
  "top-left": { source: [0.08, -0.12], axis: [0, 1], conicDeg: 180 },
  "top-right": { source: [0.92, -0.12], axis: [0, 1], conicDeg: 180 },
  left: { source: [-0.12, 0.5], axis: [1, 0], conicDeg: 90 },
  right: { source: [1.12, 0.5], axis: [-1, 0], conicDeg: 270 },
  "bottom-center": { source: [0.5, 1.12], axis: [0, -1], conicDeg: 0 },
};

/** The unit vector across the axis. A positive lean turns the fan toward it. */
export const crossAxis = (axis: Vec2): Vec2 => [axis[1], -axis[0] + 0];

// ---------------------------------------------------------------------------------------------
// Pointer

export interface Pointer {
  readonly x: number;
  readonly y: number;
}

export const NO_POINTER: Pointer = { x: 0, y: 0 };

/** Where the pointer is within a box, from -1 to 1 on each axis from its center, clamped. */
export const pointerTarget = (
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): Pointer => {
  if (rect.width <= 0 || rect.height <= 0) return NO_POINTER;
  return {
    x: clamp(((clientX - rect.left) / rect.width) * 2 - 1, -1, 1),
    y: clamp(((clientY - rect.top) / rect.height) * 2 - 1, -1, 1),
  };
};

/** One step of exponential smoothing toward a target; the same at any frame rate. */
export const smoothTo = (
  current: number,
  target: number,
  dtMs: number,
  tauMs: number = POINTER_TAU_MS,
): number => current + (target - current) * (1 - Math.exp(-Math.max(0, dtMs) / tauMs));

export const smoothPointer = (current: Pointer, target: Pointer, dtMs: number): Pointer => ({
  x: smoothTo(current.x, target.x, dtMs),
  y: smoothTo(current.y, target.y, dtMs),
});

/** The pointer's offset across the beam, from -1 to 1. */
export const crossOffset = (origin: RayOrigin, pointer: Pointer): number => {
  const [cx, cy] = crossAxis(ORIGINS[origin].axis);
  return clamp(pointer.x * cx + pointer.y * cy, -1, 1);
};

/** How far the fan turns, in radians. */
export const leanAngle = (origin: RayOrigin, pointer: Pointer): number =>
  crossOffset(origin, pointer) * MAX_LEAN;

/** The next animation time, in seconds. A slow animation takes a slow step. */
export const advanceTime = (time: number, dtMs: number, speed: number): number =>
  time + (clamp(dtMs, 0, MAX_STEP_MS) / 1000) * Math.max(0, speed);

/** Whether enough time has passed since the last frame to draw another. */
export const frameDue = (now: number, last: number): boolean => now - last >= FRAME_INTERVAL_MS;

// ---------------------------------------------------------------------------------------------
// Size

export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

/** The drawing buffer for a box of this many CSS pixels. */
export const canvasSize = (cssWidth: number, cssHeight: number, dpr: number): CanvasSize => {
  const ratio = clamp(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, 1, MAX_DPR);
  return {
    width: Math.max(1, Math.round(cssWidth * ratio)),
    height: Math.max(1, Math.round(cssHeight * ratio)),
  };
};

// ---------------------------------------------------------------------------------------------
// Color

export const clamp01 = (value: number): number => clamp(value, 0, 1);

const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;
const CHANNEL = new RegExp(`^(${NUMBER})(%?)$`, "i");

const channel = (text: string, scale: number): number | null => {
  const match = CHANNEL.exec(text);
  if (match === null) return null;
  const value = Number(match[1]);
  return clamp01(match[2] === "%" ? value / 100 : value / scale);
};

/**
 * The red, green and blue of a computed CSS color, each from 0 to 1. Browsers serialize a
 * computed color as `rgb()`, `rgba()` or `color(srgb ...)`; anything else (a name, a hex, a
 * color space this does not know) answers null, and the caller uses the theme's fallback.
 */
export const parseColor = (text: string): Rgb | null => {
  const source = text.trim();
  const rgb = /^rgba?\((.*)\)$/i.exec(source);
  const srgb = /^color\(\s*srgb\s+(.*)\)$/i.exec(source);
  const inner = rgb?.[1] ?? srgb?.[1];
  if (inner === undefined) return null;
  const [colors = "", alpha] = inner.split("/");
  const parts = colors
    .replaceAll(",", " ")
    .split(/\s+/)
    .filter((part) => part !== "");
  // `rgba(1, 2, 3, 0.5)` has its alpha last; `rgb(1 2 3 / 0.5)` has it after a slash.
  if (alpha === undefined && rgb !== null && parts.length === 4) parts.pop();
  if (parts.length !== 3) return null;
  const scale = srgb === null ? 255 : 1;
  const r = channel(parts[0] ?? "", scale);
  const g = channel(parts[1] ?? "", scale);
  const b = channel(parts[2] ?? "", scale);
  return r === null || g === null || b === null ? null : [r, g, b];
};

export type Scheme = "light" | "dark";

/** The scheme the page is in: the visitor's choice when there is one, else the browser's. */
export const resolveScheme = (
  colorScheme: string,
  dataTheme: string | null,
  prefersDark: boolean,
): Scheme => {
  if (colorScheme === "dark" || colorScheme === "light") return colorScheme;
  if (dataTheme === "dark" || dataTheme === "light") return dataTheme;
  return prefersDark ? "dark" : "light";
};

const WHITE: Rgb = [1, 1, 1];
const BLUE_GRAY: Rgb = [0.36, 0.45, 0.6];

/** What the rays use when the theme's color cannot be read. */
export const defaultColor = (scheme: Scheme): Rgb => (scheme === "dark" ? WHITE : BLUE_GRAY);

const mixRgb = (a: Rgb, b: Rgb, amount: number): Rgb => [
  mix(a[0], b[0], amount),
  mix(a[1], b[1], amount),
  mix(a[2], b[2], amount),
];

/**
 * The theme's text color, turned into the color of the light: a little toward white on the dark
 * page, and toward a blue-gray on the light one, where white light could not show.
 */
export const tintFor = (theme: Rgb, scheme: Scheme): Rgb =>
  scheme === "dark" ? mixRgb(theme, WHITE, 0.4) : mixRgb(theme, BLUE_GRAY, 0.7);

/** The most alpha, per unit of `intensity`, near the source: 0.8 gives 0.4 in the dark. */
export const ALPHA_PER_INTENSITY = 0.5;

/** A light veil over a light page needs less alpha than white light over a dark one. */
export const SCHEME_ALPHA: Readonly<Record<Scheme, number>> = { dark: 1, light: 0.75 };

// ---------------------------------------------------------------------------------------------
// Uniforms

export interface RayParams {
  readonly origin: RayOrigin;
  readonly rayLength: number;
  readonly intensity: number;
  readonly speed: number;
  readonly flicker: number;
}

export const DEFAULTS: RayParams = {
  origin: "top-center",
  rayLength: 1,
  intensity: 0.8,
  speed: 1,
  flicker: 0.15,
};

export type Uniforms = Readonly<Record<(typeof UNIFORM_NAMES)[number], readonly number[]>>;

export const UNIFORM_NAMES = [
  "u_aspect",
  "u_time",
  "u_source",
  "u_axis",
  "u_lean",
  "u_length",
  "u_alpha",
  "u_flicker",
  "u_color",
] as const;

/**
 * Every value the shader reads. Lengths are in box heights, so the shader works in a space where
 * the box is `aspect` wide and 1 high, with y growing downward.
 */
export const rayUniforms = (
  params: RayParams,
  size: CanvasSize,
  pointer: Pointer,
  time: number,
  color: Rgb,
  scheme: Scheme,
): Uniforms => {
  const geometry = ORIGINS[params.origin];
  const aspect = size.width / size.height;
  const lean = leanAngle(params.origin, pointer);
  const [cx, cy] = crossAxis(geometry.axis);
  const shift = crossOffset(params.origin, pointer) * HAZE_SHIFT;
  const along = geometry.axis[0] === 0 ? 1 : aspect;
  return {
    u_aspect: [aspect],
    u_time: [time],
    u_source: [geometry.source[0] * aspect + cx * shift, geometry.source[1] + cy * shift],
    u_axis: geometry.axis,
    u_lean: [lean],
    u_length: [Math.max(0.05, params.rayLength) * along],
    u_alpha: [clamp(params.intensity, 0, 2) * ALPHA_PER_INTENSITY * SCHEME_ALPHA[scheme]],
    u_flicker: [clamp01(params.flicker)],
    u_color: color,
  };
};

// ---------------------------------------------------------------------------------------------
// Shaders

export const VERTEX_SHADER = `attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * One triangle covers the box. For each pixel the shader finds its angle around the source and its
 * distance from it. Brightness across the angle is smooth random values at three scales, wide
 * shafts with finer ones inside them, so no two repeat; they drift with time and dust moves
 * along them. Distance fades it out by `u_length`. A hazy glow sits around the source. The result is
 * premultiplied, so it composes over any page.
 */
export const FRAGMENT_SHADER = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform float u_aspect;
uniform float u_time;
uniform vec2 u_source;
uniform vec2 u_axis;
uniform float u_lean;
uniform float u_length;
uniform float u_alpha;
uniform float u_flicker;
uniform vec3 u_color;

const float HALF_FAN = 1.4;

float hash(float n) {
  return fract(sin(n * 127.1) * 43758.5453);
}

// Smooth random values along a line: the shafts have no period, so no two of them repeat.
float noise1(float x) {
  float i = floor(x);
  float f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash(i), hash(i + 1.0), f);
}

float shafts(float w, float r, float t) {
  float wide = noise1(w * 5.5 + t * 0.10 + 3.0);
  float mid = noise1(w * 14.0 - t * 0.16 + 11.0);
  float fine = noise1(w * 38.0 + t * 0.22 + 23.0);
  float sum = wide * 0.5 + mid * 0.32 + fine * 0.18;
  float body = smoothstep(0.30, 0.78, sum);
  // Dust drifting through the beams makes them breathe along their length.
  float dust = 0.78 + 0.22 * noise1(r * 7.0 - t * 0.35 + w * 9.0);
  return body * dust;
}

void main() {
  vec2 p = vec2(v_uv.x * u_aspect, 1.0 - v_uv.y);
  vec2 d = p - u_source;
  vec2 n = vec2(u_axis.y, -u_axis.x);
  float r = length(d);
  float angle = atan(dot(d, n), dot(d, u_axis)) - u_lean;

  float reach = r / u_length;
  float fall = pow(clamp(1.0 - reach, 0.0, 1.0), 1.5);
  float fan = 1.0 - smoothstep(HALF_FAN * 0.45, HALF_FAN, abs(angle));
  float near = smoothstep(0.0, 0.12, r);

  float t = u_time;
  float flick = 1.0 - u_flicker * (0.5 + 0.5 * sin(t * 0.37) * sin(t * 0.23 + 1.0));
  float ray = mix(0.6, shafts(angle, r, t), near);

  float glow = exp(-pow(r / (0.34 * u_length), 1.15));
  float a = (ray * fall * fan * 1.15 + glow * 0.85) * flick;

  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  a = clamp(a * u_alpha + dither / 255.0, 0.0, 1.0);
  gl_FragColor = vec4(u_color * a, a);
}
`;

// ---------------------------------------------------------------------------------------------
// The CSS fallback, for a browser without WebGL

const wave = (value: number): number => 0.5 + 0.5 * Math.sin(value);

/** A pure-JS twin of the shader's beams, drawn once, to give the fallback its stripes. */
export const beamPattern = (angle: number, time: number = STATIC_TIME): number => {
  const a = wave(angle * 34 + time * 0.9 + 1.3);
  const b = wave(angle * 57 - time * 0.7 + 4.1);
  const c = wave(angle * 19 + time * 0.55 + 2 + 1.5 * Math.sin(angle * 6 - time * 0.3));
  const d = wave(angle * 91 + time * 1.1 + 0.7);
  const sum = 0.42 * a * a + 0.3 * b ** 3 + 0.45 * c + 0.12 * d;
  const x = clamp01((sum - 0.2) / 0.75);
  const uneven =
    0.65 + 0.35 * Math.sin(angle * 8 - time * 0.35 + 0.8) * Math.sin(angle * 3 + time * 0.21);
  return x * x * (3 - 2 * x) * uneven;
};

/** The fan is this many degrees wide in the fallback. */
export const FALLBACK_FAN_DEG = 120;
const FALLBACK_STEP_DEG = 2;
/** The strongest stripe, as a percentage of the theme color. */
const FALLBACK_PEAK_PCT = 22;

/** Where the source sits in the fallback's gradients, as CSS percentages. */
export const fallbackCenter = (origin: RayOrigin): string => {
  const [x, y] = ORIGINS[origin].source;
  return `${Math.round(x * 100)}% ${Math.round(y * 100)}%`;
};

const mixPct = (pct: number): string => `color-mix(in srgb, currentColor ${pct}%, transparent)`;

/** Stripes of light inside a fan, then a glow at the source, as `background-image`. */
export const fallbackBackground = (origin: RayOrigin): string => {
  const geometry = ORIGINS[origin];
  const half = FALLBACK_FAN_DEG / 2;
  const stops: string[] = [];
  for (let deg = 0; deg <= FALLBACK_FAN_DEG; deg += FALLBACK_STEP_DEG) {
    // The fan is widest in the middle and dies out at both edges.
    const edge = Math.sin((Math.PI * deg) / FALLBACK_FAN_DEG);
    const pct = Math.round(
      FALLBACK_PEAK_PCT * edge * (0.25 + 0.75 * beamPattern(((deg - half) * Math.PI) / 180)),
    );
    stops.push(`${mixPct(pct)} ${deg}deg`);
  }
  const center = fallbackCenter(origin);
  const fan = `conic-gradient(from ${geometry.conicDeg - half}deg at ${center}, ${stops.join(", ")}, transparent ${FALLBACK_FAN_DEG}deg)`;
  const glow = `radial-gradient(ellipse 45% 30% at ${center}, ${mixPct(28)}, transparent)`;
  return `${glow}, ${fan}`;
};

/** The fallback fades with distance, as the shader does, by masking it with one radial gradient. */
export const fallbackMask = (origin: RayOrigin, rayLength: number): string => {
  const length = Math.max(0.05, rayLength);
  const vertical = ORIGINS[origin].axis[0] === 0;
  const across = Math.round(100 * length);
  const along = Math.round(115 * length);
  const size = vertical ? `${across}% ${along}%` : `${along}% ${across}%`;
  return `radial-gradient(ellipse ${size} at ${fallbackCenter(origin)}, black 0%, transparent 100%)`;
};
