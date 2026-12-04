import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  FRAGMENT_SHADER,
  FRAME_INTERVAL_MS,
  HAZE_SHIFT,
  MAX_DPR,
  MAX_LEAN,
  NO_POINTER,
  ORIGINS,
  POINTER_TAU_MS,
  STATIC_TIME,
  UNIFORM_NAMES,
  VERTEX_SHADER,
  advanceTime,
  beamPattern,
  canvasSize,
  clamp,
  crossAxis,
  crossOffset,
  defaultColor,
  fallbackBackground,
  fallbackCenter,
  fallbackMask,
  frameDue,
  leanAngle,
  parseColor,
  pointerTarget,
  rayUniforms,
  resolveScheme,
  smoothPointer,
  smoothTo,
  tintFor,
  type RayOrigin,
  type Rgb,
} from "./rays";

const ORIGIN_NAMES = [
  "top-center",
  "top-left",
  "top-right",
  "left",
  "right",
  "bottom-center",
] as const satisfies readonly RayOrigin[];

const byName = (a: string, b: string): number => a.localeCompare(b);

it("tests every origin there is", () => {
  expect(ORIGIN_NAMES.toSorted(byName)).toEqual(Object.keys(ORIGINS).toSorted(byName));
});
const RECT = { left: 100, top: 50, width: 400, height: 200 };

describe("origins", () => {
  it.each(ORIGIN_NAMES)(
    "%s has a unit axis, a source outside its edge and a matching angle",
    (name) => {
      const { source, axis, conicDeg } = ORIGINS[name];
      expect(Math.hypot(axis[0], axis[1])).toBe(1);
      // The source lies outside the box on the side the rays come from.
      const outside = source[0] < 0 || source[0] > 1 || source[1] < 0 || source[1] > 1;
      expect(outside).toBe(true);
      // A conic angle of 0 is up and grows clockwise: the axis in screen coordinates.
      const radians = (conicDeg * Math.PI) / 180;
      expect(Math.sin(radians)).toBeCloseTo(axis[0], 10);
      expect(-Math.cos(radians)).toBeCloseTo(axis[1], 10);
    },
  );

  it("points the rays from the source into the box", () => {
    for (const name of ORIGIN_NAMES) {
      const { source, axis } = ORIGINS[name];
      const toCenter: [number, number] = [0.5 - source[0], 0.5 - source[1]];
      expect(toCenter[0] * axis[0] + toCenter[1] * axis[1]).toBeGreaterThan(0);
    }
  });

  it("turns the axis a quarter turn for the cross axis, without a negative zero", () => {
    expect(crossAxis([0, 1])).toEqual([1, 0]);
    expect(crossAxis([1, 0])).toEqual([0, -1]);
    expect(crossAxis([-1, 0])).toEqual([0, 1]);
    expect(crossAxis([0, -1])).toEqual([-1, 0]);
    expect(Object.is(crossAxis([1, 0])[0], 0)).toBe(true);
  });
});

describe("clamp", () => {
  it.each([
    [5, 0, 1, 1],
    [-5, 0, 1, 0],
    [0.5, 0, 1, 0.5],
  ])("clamp(%d, %d, %d) = %d", (value, low, high, expected) => {
    expect(clamp(value, low, high)).toBe(expected);
  });
});

describe("the pointer", () => {
  it.each([
    ["the center", 300, 150, 0, 0],
    ["the top left corner", 100, 50, -1, -1],
    ["the bottom right corner", 500, 250, 1, 1],
    ["far outside, clamped", 5000, -5000, 1, -1],
    ["a quarter across", 200, 150, -0.5, 0],
  ])("%s gives (%d, %d) -> (%d, %d)", (_name, x, y, tx, ty) => {
    expect(pointerTarget(x, y, RECT)).toEqual({ x: tx, y: ty });
  });

  it.each([
    [0, 100],
    [100, 0],
    [-5, -5],
  ])("a box %d wide and %d high has no pointer", (width, height) => {
    expect(pointerTarget(10, 10, { left: 0, top: 0, width, height })).toBe(NO_POINTER);
  });

  it("eases with the time constant: after one tau it has covered 1 - 1/e of the way", () => {
    expect(smoothTo(0, 1, POINTER_TAU_MS)).toBeCloseTo(1 - Math.exp(-1), 12);
    expect(smoothTo(0, 1, 0)).toBe(0);
    expect(smoothTo(0, 1, -50)).toBe(0);
    expect(smoothTo(0.5, 0.5, 1000)).toBe(0.5);
    expect(smoothTo(0, 1, 100, 100)).toBeCloseTo(1 - Math.exp(-1), 12);
  });

  it("is frame rate independent: two half steps equal one whole step", () => {
    const whole = smoothTo(-1, 1, 80);
    const halves = smoothTo(smoothTo(-1, 1, 40), 1, 40);
    expect(halves).toBeCloseTo(whole, 12);
  });

  it.each([
    [0, 1],
    [16, 1],
    [250, 1],
    [5000, 1],
  ])("never overshoots its target: %d ms toward %d", (dt, target) => {
    const next = smoothTo(-1, target, dt);
    expect(next).toBeGreaterThanOrEqual(-1);
    expect(next).toBeLessThanOrEqual(target);
  });

  it("smooths both axes", () => {
    const next = smoothPointer({ x: 0, y: 0 }, { x: 1, y: -1 }, POINTER_TAU_MS);
    expect(next.x).toBeCloseTo(1 - Math.exp(-1), 12);
    expect(next.y).toBeCloseTo(-(1 - Math.exp(-1)), 12);
  });
});

describe("the lean", () => {
  it.each<[RayOrigin, number, number, number]>([
    ["top-center", 1, 0, 1],
    ["top-center", -1, 0, -1],
    ["top-center", 0, 1, 0],
    ["top-left", 0.5, 1, 0.5],
    ["bottom-center", 1, 0, -1],
    ["left", 0, 1, -1],
    ["left", 0, -1, 1],
    ["right", 0, 1, 1],
    ["right", 1, 0, 0],
  ])("%s with the pointer at (%d, %d) leans %d of the most", (origin, x, y, share) => {
    expect(crossOffset(origin, { x, y })).toBeCloseTo(share, 12);
    expect(leanAngle(origin, { x, y })).toBeCloseTo(share * MAX_LEAN, 12);
  });

  it("is straight down with no pointer and at most 12 degrees either way", () => {
    expect(leanAngle("top-center", NO_POINTER)).toBe(0);
    expect(MAX_LEAN).toBeCloseTo((12 * Math.PI) / 180, 12);
    for (const origin of ORIGIN_NAMES) {
      for (const x of [-9, -1, 0, 1, 9]) {
        for (const y of [-9, -1, 0, 1, 9]) {
          expect(Math.abs(leanAngle(origin, { x, y }))).toBeLessThanOrEqual(MAX_LEAN + 1e-12);
        }
      }
    }
  });
});

describe("time", () => {
  it.each([
    [0, 50, 1, 0.05],
    [2, 50, 2, 2.1],
    [2, 50, 0, 2],
    [2, 50, -1, 2],
    [1, 16, 1, 1.016],
    // A long gap (a hidden tab) advances by a hundred milliseconds at most.
    [1, 60_000, 1, 1.1],
    [1, -50, 1, 1],
  ])("advanceTime(%d, %d ms, speed %d) = %d", (time, dt, speed, expected) => {
    expect(advanceTime(time, dt, speed)).toBeCloseTo(expected, 12);
  });

  it.each([
    [100, 0, true],
    [24, 0, true],
    [23.9, 0, false],
    [1016 + FRAME_INTERVAL_MS, 1016, true],
    [1016 + 16.7, 1016, false],
  ])("a frame at %d after one at %d is due: %s", (now, last, due) => {
    expect(frameDue(now, last)).toBe(due);
  });
});

describe("the drawing buffer", () => {
  it.each([
    [800, 400, 1, 800, 400],
    [800, 400, 2, 1200, 600],
    [800, 400, 1.25, 1000, 500],
    [800, 400, 0.5, 800, 400],
    [800, 400, 0, 800, 400],
    [800, 400, Number.NaN, 800, 400],
    [800, 400, Number.POSITIVE_INFINITY, 800, 400],
    [0, 0, 2, 1, 1],
    [333, 111, 1.5, 500, 167],
  ])("%d x %d CSS pixels at %d is %d x %d", (w, h, dpr, width, height) => {
    expect(canvasSize(w, h, dpr)).toEqual({ width, height });
  });

  it("caps the ratio", () => {
    expect(MAX_DPR).toBe(1.5);
  });
});

describe("computed colors", () => {
  it.each<[string, Rgb | null]>([
    ["rgb(255, 0, 0)", [1, 0, 0]],
    ["rgb(0 255 0)", [0, 1, 0]],
    ["rgba(0, 0, 255, 0.5)", [0, 0, 1]],
    ["rgb(51 102 153 / 50%)", [0.2, 0.4, 0.6]],
    ["rgb(100% 50% 0%)", [1, 0.5, 0]],
    ["RGB(255,255,255)", [1, 1, 1]],
    ["  rgb(0, 0, 0)  ", [0, 0, 0]],
    ["rgb(300, -5, 255)", [1, 0, 1]],
    ["color(srgb 1 0.5 0)", [1, 0.5, 0]],
    ["color(srgb 0.2 0.4 0.6 / 0.3)", [0.2, 0.4, 0.6]],
    ["color(srgb 100% 0% 50%)", [1, 0, 0.5]],
    ["rgb(1.5e2 0 0)", [150 / 255, 0, 0]],
    ["rgb(.5 0 0)", [0.5 / 255, 0, 0]],
    ["#ffffff", null],
    ["red", null],
    ["", null],
    ["oklch(0.7 0.1 200)", null],
    ["color(display-p3 1 0 0)", null],
    ["rgb(1 2)", null],
    ["rgb(1 2 3 4 5)", null],
    ["rgb(a b c)", null],
    ["rgb(1 2 c)", null],
    ["rgb(1 b 3)", null],
    ["rgb(1, 2, 3, 4, 5)", null],
  ])("reads %j as %j", (text, expected) => {
    const parsed = parseColor(text);
    if (expected === null) expect(parsed).toBeNull();
    else {
      expect(parsed).not.toBeNull();
      expected.forEach((value, index) => expect(parsed?.[index]).toBeCloseTo(value, 10));
    }
  });
});

describe("the scheme", () => {
  it.each<[string, string | null, boolean, "light" | "dark"]>([
    ["dark", null, false, "dark"],
    ["light", null, true, "light"],
    ["", "dark", false, "dark"],
    ["", "light", true, "light"],
    ["light", "dark", true, "light"],
    ["", null, true, "dark"],
    ["", null, false, "light"],
    ["light dark", "sepia", true, "dark"],
    ["light dark", null, false, "light"],
  ])(
    "color-scheme %j, data-theme %j, browser dark %s: %s",
    (colorScheme, dataTheme, prefers, scheme) => {
      expect(resolveScheme(colorScheme, dataTheme, prefers)).toBe(scheme);
    },
  );

  it("makes white light on dark pages and a blue-gray veil on light ones", () => {
    expect(defaultColor("dark")).toEqual([1, 1, 1]);
    const veil = defaultColor("light");
    expect(veil[2]).toBeGreaterThan(veil[0]);
    expect(Math.max(...veil)).toBeLessThan(0.8);
  });

  it("tints a near white toward pure white, and a near black toward blue-gray", () => {
    const light = tintFor([0.95, 0.95, 0.95], "dark");
    expect(light.every((value) => value > 0.95)).toBe(true);
    const veil = tintFor([0.07, 0.07, 0.07], "light");
    expect(veil[2]).toBeGreaterThan(veil[0]);
    expect(veil.every((value) => value > 0.07 && value < 0.7)).toBe(true);
  });
});

describe("uniforms", () => {
  const SIZE = { width: 1600, height: 800 };
  const WHITE: Rgb = [1, 1, 1];

  it("names every uniform the shader declares, and no other", () => {
    const declared = [...FRAGMENT_SHADER.matchAll(/^uniform \w+ (\w+);/gm)].map((m) => m[1] ?? "");
    expect(declared.toSorted(byName)).toEqual(UNIFORM_NAMES.toSorted(byName));
    expect(
      Object.keys(rayUniforms(DEFAULTS, SIZE, NO_POINTER, 0, WHITE, "dark")).toSorted(byName),
    ).toEqual(UNIFORM_NAMES.toSorted(byName));
  });

  it("gives a vec2 two numbers, a vec3 three and a float one", () => {
    const u = rayUniforms(DEFAULTS, SIZE, NO_POINTER, 0, WHITE, "dark");
    for (const [name, value] of Object.entries(u)) {
      const type = new RegExp(`uniform (\\w+) ${name};`).exec(FRAGMENT_SHADER)?.[1];
      const length = { float: 1, vec2: 2, vec3: 3 }[type ?? ""];
      expect(value, name).toHaveLength(length ?? -1);
    }
  });

  it("derives the defaults for a wide box with no pointer", () => {
    const u = rayUniforms(DEFAULTS, SIZE, NO_POINTER, STATIC_TIME, WHITE, "dark");
    expect(u.u_aspect).toEqual([2]);
    expect(u.u_time).toEqual([STATIC_TIME]);
    expect(u.u_source).toEqual([1, -0.12]);
    expect(u.u_axis).toEqual([0, 1]);
    expect(u.u_lean).toEqual([0]);
    expect(u.u_length).toEqual([1]);
    // 0.8 intensity is a 0.4 alpha at the source, within the brief's 0.35 to 0.5.
    expect(u.u_alpha[0]).toBeCloseTo(0.4, 12);
    expect(u.u_flicker).toEqual([0.15]);
    expect(u.u_color).toEqual([1, 1, 1]);
  });

  it("lengthens the rays along a horizontal axis by the aspect", () => {
    const u = rayUniforms(
      { ...DEFAULTS, origin: "left", rayLength: 0.5 },
      SIZE,
      NO_POINTER,
      0,
      WHITE,
      "dark",
    );
    expect(u.u_length).toEqual([1]);
    expect(u.u_axis).toEqual([1, 0]);
    expect(u.u_source[0]).toBeCloseTo(-0.12 * 2, 12);
  });

  it("leans the fan and shifts the haze with the pointer", () => {
    const u = rayUniforms(DEFAULTS, SIZE, { x: 1, y: 1 }, 0, WHITE, "dark");
    expect(u.u_lean[0]).toBeCloseTo(MAX_LEAN, 12);
    expect(u.u_source[0]).toBeCloseTo(1 + HAZE_SHIFT, 12);
    expect(u.u_source[1]).toBeCloseTo(-0.12, 12);
    const left = rayUniforms(
      { ...DEFAULTS, origin: "left" },
      SIZE,
      { x: 0, y: -1 },
      0,
      WHITE,
      "dark",
    );
    expect(left.u_source[1]).toBeCloseTo(0.5 - HAZE_SHIFT, 12);
  });

  it.each([
    [0.8, "dark", 0.4],
    [1, "dark", 0.5],
    [0, "dark", 0],
    [-3, "dark", 0],
    [9, "dark", 1],
    [0.8, "light", 0.3],
  ] as const)("intensity %d in the %s scheme gives alpha %d", (intensity, scheme, alpha) => {
    const u = rayUniforms({ ...DEFAULTS, intensity }, SIZE, NO_POINTER, 0, WHITE, scheme);
    expect(u.u_alpha[0]).toBeCloseTo(alpha, 12);
  });

  it("keeps the length positive and the flicker within 0 to 1", () => {
    const u = rayUniforms(
      { ...DEFAULTS, rayLength: -2, flicker: 7 },
      SIZE,
      NO_POINTER,
      0,
      WHITE,
      "dark",
    );
    expect(u.u_length[0]).toBeGreaterThan(0);
    expect(u.u_flicker).toEqual([1]);
    expect(
      rayUniforms({ ...DEFAULTS, flicker: -1 }, SIZE, NO_POINTER, 0, WHITE, "dark").u_flicker,
    ).toEqual([0]);
  });
});

describe("the shaders", () => {
  it("fill the whole box from one triangle and write premultiplied color", () => {
    expect(VERTEX_SHADER).toContain("attribute vec2 a_pos");
    expect(FRAGMENT_SHADER).toContain("gl_FragColor = vec4(u_color * a, a)");
    expect(FRAGMENT_SHADER).toContain("precision");
  });

  it("agrees with the unit tests on the fan: no ray outside it, a half fan of 1.05 rad", () => {
    expect(FRAGMENT_SHADER).toContain("const float HALF_FAN = 1.05;");
  });
});

describe("the fallback", () => {
  it.each(ORIGIN_NAMES)("centers %s on its source", (origin) => {
    const [x, y] = ORIGINS[origin].source;
    expect(fallbackCenter(origin)).toBe(`${Math.round(x * 100)}% ${Math.round(y * 100)}%`);
    expect(fallbackBackground(origin)).toContain(`at ${fallbackCenter(origin)}`);
    expect(fallbackMask(origin, 1)).toContain(`at ${fallbackCenter(origin)}`);
  });

  it.each(ORIGIN_NAMES)("turns the %s fan toward its axis", (origin) => {
    const { conicDeg } = ORIGINS[origin];
    expect(fallbackBackground(origin)).toContain(`conic-gradient(from ${conicDeg - 60}deg`);
  });

  it("is built from theme-colored gradients only, with no hex color", () => {
    const image = fallbackBackground("top-center");
    expect(image).toContain("color-mix(in srgb, currentColor");
    expect(image).toContain("radial-gradient");
    expect(image).not.toMatch(/#[0-9a-f]{3,8}/i);
    // The fan starts and ends clear, so no hard edge shows.
    expect(image).toMatch(/currentColor 0%, transparent\) 0deg/);
    expect(image).toMatch(/currentColor 0%, transparent\) 120deg/);
    expect(image).toMatch(/, transparent 120deg\)/);
  });

  it("reaches farther with a longer ray, along the axis", () => {
    expect(fallbackMask("top-center", 1)).toContain("ellipse 100% 115%");
    expect(fallbackMask("top-center", 0.5)).toContain("ellipse 50% 58%");
    expect(fallbackMask("left", 1)).toContain("ellipse 115% 100%");
    expect(fallbackMask("top-center", -1)).toContain("ellipse 5% 6%");
  });

  it("stripes between 0 and 1, differently at different angles", () => {
    const values = Array.from({ length: 200 }, (_v, i) => beamPattern((i - 100) * 0.01));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(0.5);
    expect(beamPattern(0.3, 0)).not.toBe(beamPattern(0.3, 3));
  });
});
