// Adapted from LightRays of React Bits (https://reactbits.dev/backgrounds/light-rays) by David Haz.
//
// Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0: this file stays under
// that license, not under the AGPL-3.0 of the rest of the repository, and it is not for sale,
// sublicense or redistribution on its own, in a bundle or as a port. The license text is in
// THIRD_PARTY.md. What changed from the original: the pure parts moved here from the component so
// that tests can reach them, and the colors of the light and the dark page can differ.

export type RaysOrigin =
  | "top-center"
  | "top-left"
  | "top-right"
  | "right"
  | "left"
  | "bottom-center"
  | "bottom-right"
  | "bottom-left";

export interface LightRaysProps {
  raysOrigin?: RaysOrigin;
  raysColor?: string;
  /** The color on a light page, when it differs; `raysColor` otherwise. */
  lightColor?: string;
  raysSpeed?: number;
  lightSpread?: number;
  rayLength?: number;
  rayDensity?: number;
  tilt?: number;
  raySharpness?: number;
  glow?: number;
  haze?: number;
  atmosphere?: number;
  intensity?: number;
  pulsating?: boolean;
  fadeDistance?: number;
  saturation?: number;
  followMouse?: boolean;
  mouseInfluence?: number;
  cursorShadow?: boolean;
  clickPulse?: boolean;
  noiseAmount?: number;
  distortion?: number;
  intro?: boolean;
  /** Ink for a light page (true), light for a dark one (false), or whichever the page is in. */
  lightMode?: boolean | "auto";
  opacity?: number;
  maxDevicePixelRatio?: number;
  className?: string;
}

export interface Origin {
  readonly anchor: readonly [number, number];
  readonly dir: readonly [number, number];
}

export interface Settings {
  origin: Origin;
  color: readonly number[];
  lightColor: readonly number[];
  speed: number;
  spread: number;
  length: number;
  density: number;
  tilt: number;
  sharpness: number;
  glow: number;
  haze: number;
  atmosphere: number;
  intensity: number;
  pulsating: boolean;
  fade: number;
  saturation: number;
  follow: boolean;
  influence: number;
  cursorShadow: boolean;
  clickPulse: boolean;
  noise: number;
  distortion: number;
  intro: boolean;
  lightMode: boolean | "auto";
  opacity: number;
  maxRatio: number;
}

/** The most pixels a buffer holds. */
export const PIXEL_BUDGET = 2.4e6;
/** The clicks that ripple through the rays at once. */
export const MAX_PULSES = 4;
/** Seconds a ripple lasts. */
export const PULSE_SECONDS = 2;

export const ORIGINS: Readonly<Record<RaysOrigin, Origin>> = {
  "top-left": { anchor: [0, -0.2], dir: [0, 1] },
  "top-center": { anchor: [0.5, -0.2], dir: [0, 1] },
  "top-right": { anchor: [1, -0.2], dir: [0, 1] },
  left: { anchor: [-0.2, 0.5], dir: [1, 0] },
  right: { anchor: [1.2, 0.5], dir: [-1, 0] },
  "bottom-left": { anchor: [0, 1.2], dir: [0, -1] },
  "bottom-center": { anchor: [0.5, 1.2], dir: [0, -1] },
  "bottom-right": { anchor: [1, 1.2], dir: [0, -1] },
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** A quintic ease from 0 to 1 over `t` from 0 to 1. */
export const smoother = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

const WHITE: readonly number[] = [1, 1, 1];

/** A color as red, green and blue from 0 to 1: a hex (#fff or #ffffff) or rgb()/rgba(). */
export const parseColor = (value: string): number[] | null => {
  const text = value.trim();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (hex?.[1] !== undefined) {
    const digits = hex[1];
    const full = digits.length === 3 ? digits.replace(/./g, (digit) => digit + digit) : digits;
    return [0, 2, 4].map((index) => Number.parseInt(full.slice(index, index + 2), 16) / 255);
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
  if (rgb !== null) {
    return [rgb[1], rgb[2], rgb[3]].map((channel) =>
      clamp(Number.parseFloat(channel ?? "0") / 255, 0, 1),
    );
  }
  return null;
};

/** The props with their defaults, each held to the range the shader makes sense in. */
export const settingsOf = (props: LightRaysProps): Settings => {
  const {
    raysOrigin = "top-center",
    raysColor = "#ffffff",
    lightColor,
    raysSpeed = 1,
    lightSpread = 0.5,
    rayLength = 3,
    rayDensity = 1,
    tilt = 0,
    raySharpness = 0.35,
    glow = 0.6,
    haze = 0.25,
    atmosphere = 1,
    intensity = 1,
    pulsating = false,
    fadeDistance = 1,
    saturation = 1,
    followMouse = true,
    mouseInfluence = 0.1,
    cursorShadow = true,
    clickPulse = true,
    noiseAmount = 0,
    distortion = 0,
    intro = true,
    lightMode = "auto",
    opacity = 1,
    maxDevicePixelRatio = 2,
  } = props;
  const color = parseColor(raysColor) ?? WHITE;
  return {
    origin: ORIGINS[raysOrigin],
    color,
    lightColor: lightColor === undefined ? color : (parseColor(lightColor) ?? color),
    speed: Math.max(0, raysSpeed),
    spread: Math.max(0.001, lightSpread),
    length: Math.max(0.01, rayLength),
    density: clamp(rayDensity, 0.1, 6),
    tilt: (clamp(tilt, -90, 90) * Math.PI) / 180,
    sharpness: clamp(raySharpness, 0, 1),
    glow: Math.max(0, glow),
    haze: clamp(haze, 0, 1),
    atmosphere: clamp(atmosphere, 0, 1),
    intensity: Math.max(0, intensity),
    pulsating,
    fade: Math.max(0.01, fadeDistance),
    saturation: Math.max(0, saturation),
    follow: followMouse,
    influence: clamp(mouseInfluence, 0, 1),
    cursorShadow,
    clickPulse,
    noise: clamp(noiseAmount, 0, 1),
    distortion,
    intro,
    lightMode,
    opacity: clamp(opacity, 0, 1),
    maxRatio: clamp(maxDevicePixelRatio, 0.5, 3),
  };
};

/**
 * Buffer pixels per CSS pixel. Fine rays need more samples than soft ones, so the buffer follows
 * the density and sharpness; a screen's ratio, the cap and the pixel budget bound it from above.
 */
export const bufferRatio = (
  settings: Pick<Settings, "density" | "sharpness" | "noise" | "maxRatio">,
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
): number => {
  const detail = settings.density * (0.35 + 0.65 * settings.sharpness);
  const sampling = Math.max(clamp(0.35 + 0.3 * detail, 0.5, 2), settings.noise > 0 ? 1 : 0);
  return Math.min(
    devicePixelRatio || 1,
    settings.maxRatio,
    sampling,
    Math.sqrt(PIXEL_BUDGET / (cssWidth * cssHeight)),
  );
};

/**
 * The direction the rays shine in: the origin's, turned by the tilt, then a share of the way
 * (`influence`) toward the point the pointer steers them to.
 */
export const aimDirection = (
  settings: Pick<Settings, "origin" | "tilt" | "follow" | "influence">,
  width: number,
  height: number,
  aimX: number,
  aimY: number,
): [number, number] => {
  const { origin, tilt } = settings;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const dirX = origin.dir[0] * cos - origin.dir[1] * sin;
  const dirY = origin.dir[0] * sin + origin.dir[1] * cos;
  if (!settings.follow || settings.influence <= 0) return [dirX, dirY];
  const mx = aimX * width - origin.anchor[0] * width;
  const my = aimY * height - origin.anchor[1] * height;
  const length = Math.hypot(mx, my) || 1;
  const bx = dirX + (mx / length - dirX) * settings.influence;
  const by = dirY + (my / length - dirY) * settings.influence;
  const blended = Math.hypot(bx, by) || 1;
  return [bx / blended, by / blended];
};

/** The ripples of clicks as the shader's `vec4[MAX_PULSES]`: center, width, strength, unused. */
export const pulseData = (pulses: readonly { age: number }[], out: Float32Array): Float32Array => {
  out.fill(0);
  pulses.forEach((pulse, index) => {
    const t = pulse.age;
    out[index * 4] = 0.05 + t * 1.05;
    out[index * 4 + 1] = 0.14 + t * 0.14;
    out[index * 4 + 2] = 0.9 * smoother(t / 0.15) * (1 - smoother(t / PULSE_SECONDS));
  });
  return out;
};

export type Scheme = "light" | "dark";

/** The color scheme the page is in: a chosen mode on <html> first, the browser's otherwise. */
export const resolveScheme = (
  styleScheme: string,
  dataTheme: string | null,
  prefersDark: boolean,
): Scheme => {
  if (styleScheme === "light" || styleScheme === "dark") return styleScheme;
  if (dataTheme === "light" || dataTheme === "dark") return dataTheme;
  return prefersDark ? "dark" : "light";
};

export const VERTEX_SHADER = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uScale;
uniform float uTime;
uniform vec2 uSource;
uniform vec2 uAim;
uniform float uReach;
uniform vec3 uColor;
uniform float uSpread;
uniform float uLength;
uniform float uFade;
uniform float uSaturation;
uniform float uPulsating;
uniform float uNoise;
uniform float uDistortion;
uniform float uDensity;
uniform float uSharpness;
uniform float uGlow;
uniform float uHaze;
uniform float uAtmosphere;
uniform float uIntensity;
uniform vec4 uShadow;
uniform vec4 uPulses[${MAX_PULSES}];
uniform vec2 uIntro;
uniform float uLight;
uniform float uOpacity;
out vec4 fragColor;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), w.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), w.x), w.y);
}

float shape(float strength, float width) {
  float edge = max(mix(0.5, 0.08, uSharpness), width);
  return mix(strength, smoothstep(0.62 - edge, 0.62 + edge, strength), uSharpness);
}

void main() {
  vec2 coord = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) / uScale;
  vec2 delta = coord - uSource;
  float distance = length(delta);
  vec2 dir = delta / max(distance, 1e-4);
  float cosAngle = dot(dir, uAim);
  float angle = cosAngle + uDistortion * sin(uTime * 2.0 + distance * 0.02) * 0.2;
  float slope = fwidth(angle);
  float depth = distance / uReach;

  float source = exp(-depth * depth * 9.0) * 0.9 + exp(-depth * 3.2) * 0.25;
  float glowLight = uGlow * source * smoothstep(-0.2, 0.6, cosAngle);
  float spread = pow(max(angle, 0.0), 1.0 / uSpread);
  float lengthFalloff = clamp(1.0 - distance / (uReach * uLength), 0.0, 1.0);
  float fadeFalloff = clamp(1.0 - distance / (uReach * uFade), 0.5, 1.0);
  float envelope = spread * lengthFalloff * fadeFalloff;
  float reveal = uIntensity * uIntro.y * (1.0 - smoothstep(uIntro.x - 0.35, uIntro.x, depth));
  if ((envelope * 1.6 + glowLight) * reveal < 0.0015) {
    fragColor = vec4(0.0);
    return;
  }

  float phaseA = angle * 36.2214 * uDensity + uTime * 1.5;
  float phaseB = -angle * 21.11349 * uDensity + uTime * 1.5;
  float phaseC = angle * 22.3991 * uDensity + uTime * 1.1;
  float phaseD = -angle * 18.0234 * uDensity + uTime * 1.1;
  float strengthA = clamp(0.75 + 0.15 * sin(phaseA) + 0.2 * cos(phaseB), 0.0, 1.0);
  float strengthB = clamp(0.75 + 0.15 * sin(phaseC) + 0.2 * cos(phaseD), 0.0, 1.0);
  float widthA = abs(0.15 * 36.2214 * cos(phaseA) + 0.2 * 21.11349 * sin(phaseB)) * uDensity * slope;
  float widthB = abs(0.15 * 22.3991 * cos(phaseC) + 0.2 * 18.0234 * sin(phaseD)) * uDensity * slope;
  float pulseA = uPulsating > 0.5 ? 0.8 + 0.2 * sin(uTime * 4.5) : 1.0;
  float pulseB = uPulsating > 0.5 ? 0.8 + 0.2 * sin(uTime * 3.3) : 1.0;
  float rayLight = envelope * (0.5 * shape(strengthA, widthA) * pulseA + 0.4 * shape(strengthB, widthB) * pulseB);

  if (uHaze > 0.0) {
    float around = atan(uAim.x * dir.y - uAim.y * dir.x, cosAngle);
    vec2 drift = vec2(around * 2.2 + uTime * 0.035, depth * 2.6 - uTime * 0.11);
    float fog = 0.65 * valueNoise(drift * vec2(3.0, 1.0)) + 0.35 * valueNoise(drift * vec2(7.0, 2.3) + 4.1);
    rayLight *= mix(1.0, 0.25 + 1.2 * fog, uHaze);
  }

  if (uShadow.z > 0.0) {
    vec2 toCursor = uShadow.xy - uSource;
    float cursorDistance = length(toCursor);
    float along = dot(delta, toCursor) / max(cursorDistance * cursorDistance, 1e-4);
    float side = abs(delta.x * toCursor.y - delta.y * toCursor.x) / max(cursorDistance, 1e-4);
    float trail = max(along - 1.0, 0.0);
    float width = uShadow.w * along + 0.22 * trail * cursorDistance;
    float behind = smoothstep(0.97, 1.25, along) * exp(-trail * 1.1);
    float shade = (1.0 - smoothstep(width * 0.3, width * 1.6, side)) * behind;
    rayLight *= 1.0 - uShadow.z * 0.62 * shade;
  }

  float boost = 0.0;
  for (int i = 0; i < ${MAX_PULSES}; i++) {
    vec4 wave = uPulses[i];
    if (wave.z <= 0.0) continue;
    float x = (depth - wave.x) / wave.y;
    boost += wave.z * exp(-x * x);
  }
  float light = (rayLight * (1.0 + boost) + glowLight) * reveal;

  if (uNoise > 0.0) {
    float n = fract(sin(dot(coord * 0.02 + uTime * 0.1, vec2(12.9898, 78.233))) * 43758.5453123);
    light *= 1.0 - uNoise + uNoise * n;
  }

  float near = clamp(1.2 - distance / (uResolution.y / uScale), 0.0, 1.0);
  vec3 tint = mix(vec3(0.9), vec3(0.1, 0.3, 0.5) + near * vec3(0.8, 0.6, 0.5), uAtmosphere);
  float gray = dot(tint, vec3(0.299, 0.587, 0.114));
  vec3 hue = max(mix(vec3(gray), tint, uSaturation), 0.0) * uColor;

  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  if (uLight > 0.5) {
    vec3 color = hue * light;
    float energy = max(color.r, max(color.g, color.b));
    vec3 tone = clamp(1.0 - (1.0 - hue / max(max(hue.r, max(hue.g, hue.b)), 1e-4)) * 1.8, 0.0, 1.0);
    float warm = clamp((min(tone.r, tone.g) - tone.b) * 2.0, 0.0, 1.0);
    vec3 ink = tone * (mix(0.66, 0.94, warm) - 0.1 * smoothstep(0.4, 1.2, energy));
    float density = clamp(0.82 * (1.0 - exp(-1.5 * energy * energy)) * uOpacity + grain, 0.0, 1.0);
    fragColor = vec4(ink * density, density);
    return;
  }
  float level = light < 0.75 ? light : 0.75 + 0.25 * (1.0 - exp(-(light - 0.75) / 0.25));
  float top = max(hue.r, max(hue.g, hue.b));
  hue = mix(hue, vec3(top), smoothstep(0.8, 1.0, level) * 0.45);
  vec3 shown = clamp(hue * level, 0.0, 1.0) * level;
  fragColor = vec4(clamp(shown + grain, 0.0, level) * uOpacity, level * uOpacity);
}`;
