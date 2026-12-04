import { describe, expect, it } from "vitest";
import {
  FRAGMENT_SHADER,
  MAX_PULSES,
  ORIGINS,
  PIXEL_BUDGET,
  PULSE_SECONDS,
  VERTEX_SHADER,
  aimDirection,
  bufferRatio,
  clamp,
  parseColor,
  pulseData,
  resolveScheme,
  settingsOf,
  smoother,
} from "./rays";

describe("clamp and smoother", () => {
  it.each([
    [5, 0, 1, 1],
    [-5, 0, 1, 0],
    [0.4, 0, 1, 0.4],
  ])("clamp(%j, %j, %j) is %j", (value, min, max, expected) => {
    expect(clamp(value, min, max)).toBe(expected);
  });

  it.each([
    [-1, 0],
    [0, 0],
    [0.5, 0.5],
    [1, 1],
    [3, 1],
  ])("smoother(%j) is %j", (t, expected) => {
    expect(smoother(t)).toBeCloseTo(expected, 10);
  });

  it("rises monotonically", () => {
    let previous = -1;
    for (let step = 0; step <= 100; step++) {
      const value = smoother(step / 100);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });
});

describe("parseColor", () => {
  it.each([
    ["#fff", [1, 1, 1]],
    ["#000000", [0, 0, 0]],
    ["ff0000", [1, 0, 0]],
    ["  #4068d9 ", [0x40 / 255, 0x68 / 255, 0xd9 / 255]],
    ["rgb(255, 0, 51)", [1, 0, 0.2]],
    ["rgba(0 255 0 / 0.5)", [0, 1, 0]],
    ["rgb(999, 0, 0)", [1, 0, 0]],
  ])("reads %j", (text, expected) => {
    const color = parseColor(text);
    expect(color).not.toBeNull();
    expected.forEach((channel, index) => expect(color?.[index]).toBeCloseTo(channel, 5));
  });

  it.each(["", "red", "#12", "#12345", "light-dark(#fff, #000)", "hsl(0 0% 0%)"])(
    "does not read %j",
    (text) => {
      expect(parseColor(text)).toBeNull();
    },
  );
});

describe("settingsOf", () => {
  it("fills in every default", () => {
    const settings = settingsOf({});
    expect(settings.origin).toBe(ORIGINS["top-center"]);
    expect(settings.color).toEqual([1, 1, 1]);
    expect(settings.lightColor).toBe(settings.color);
    expect(settings.lightMode).toBe("auto");
    expect(settings.intro).toBe(true);
    expect(settings.follow).toBe(true);
    expect(settings.opacity).toBe(1);
  });

  it("holds each value to its range", () => {
    const settings = settingsOf({
      raysSpeed: -2,
      lightSpread: -1,
      rayLength: 0,
      rayDensity: 100,
      tilt: 400,
      raySharpness: 4,
      glow: -1,
      haze: 3,
      atmosphere: -3,
      intensity: -1,
      fadeDistance: 0,
      saturation: -1,
      mouseInfluence: 9,
      noiseAmount: 9,
      opacity: 9,
      maxDevicePixelRatio: 0,
    });
    expect(settings).toMatchObject({
      speed: 0,
      spread: 0.001,
      length: 0.01,
      density: 6,
      sharpness: 1,
      glow: 0,
      haze: 1,
      atmosphere: 0,
      intensity: 0,
      fade: 0.01,
      saturation: 0,
      influence: 1,
      noise: 1,
      opacity: 1,
      maxRatio: 0.5,
    });
    expect(settings.tilt).toBeCloseTo(Math.PI / 2, 10);
  });

  it("takes the ink of a light page from lightColor, and falls back when it is unreadable", () => {
    expect(settingsOf({ raysColor: "#000", lightColor: "#fff" }).lightColor).toEqual([1, 1, 1]);
    expect(settingsOf({ raysColor: "#000", lightColor: "nope" }).lightColor).toEqual([0, 0, 0]);
    expect(settingsOf({ raysColor: "nope" }).color).toEqual([1, 1, 1]);
  });

  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the keys of the table
  it.each(Object.keys(ORIGINS) as (keyof typeof ORIGINS)[])("knows the origin %s", (origin) => {
    expect(settingsOf({ raysOrigin: origin }).origin).toBe(ORIGINS[origin]);
  });

  it("gives every origin a unit direction", () => {
    for (const origin of Object.values(ORIGINS)) {
      expect(Math.hypot(origin.dir[0], origin.dir[1])).toBe(1);
    }
  });
});

describe("bufferRatio", () => {
  const base = { density: 1, sharpness: 0.35, noise: 0, maxRatio: 2 };

  it.each([
    [{ ...base }, 800, 600, 3, 0.35 + 0.3 * (1 * (0.35 + 0.65 * 0.35))],
    [{ ...base, density: 6, sharpness: 1 }, 800, 600, 3, 2],
    [{ ...base, density: 0.1, sharpness: 0 }, 800, 600, 3, 0.5],
    [{ ...base, noise: 0.5, density: 0.1, sharpness: 0 }, 800, 600, 3, 1],
    [{ ...base, density: 6, sharpness: 1 }, 800, 600, 1.5, 1.5],
    [{ ...base, density: 6, sharpness: 1, maxRatio: 1 }, 800, 600, 3, 1],
    [{ ...base, density: 6, sharpness: 1 }, 800, 600, 0, 1],
  ])("is bounded for %j at %jx%j and a screen ratio of %j", (settings, w, h, dpr, expected) => {
    expect(bufferRatio(settings, w, h, dpr)).toBeCloseTo(expected, 10);
  });

  it("never spends more than the pixel budget", () => {
    const ratio = bufferRatio({ ...base, density: 6, sharpness: 1 }, 4000, 3000, 2);
    expect(4000 * ratio * 3000 * ratio).toBeLessThanOrEqual(PIXEL_BUDGET * (1 + 1e-9));
  });
});

describe("aimDirection", () => {
  const down = { origin: ORIGINS["top-center"], tilt: 0, follow: false, influence: 0 };

  it("is the origin's direction without a tilt or a pointer", () => {
    expect(aimDirection(down, 800, 600, 0.5, 0.5)).toEqual([0, 1]);
  });

  it("turns by the tilt", () => {
    const [x, y] = aimDirection({ ...down, tilt: Math.PI / 2 }, 800, 600, 0.5, 0.5);
    expect(x).toBeCloseTo(-1, 10);
    expect(y).toBeCloseTo(0, 10);
  });

  it("leans toward the pointer by the influence, and stays a unit vector", () => {
    const steer = { ...down, follow: true, influence: 0.5 };
    const [x, y] = aimDirection(steer, 800, 600, 1, 1);
    expect(x).toBeGreaterThan(0);
    expect(Math.hypot(x, y)).toBeCloseTo(1, 10);
    expect(aimDirection({ ...steer, influence: 0 }, 800, 600, 1, 1)).toEqual([0, 1]);
    expect(aimDirection({ ...steer, follow: false }, 800, 600, 1, 1)).toEqual([0, 1]);
  });

  it("copes with a pointer on the source and a direction that cancels out", () => {
    const steer = { ...down, origin: { anchor: [0.5, 0.5], dir: [0, 1] } as const };
    expect(aimDirection({ ...steer, follow: true, influence: 1 }, 800, 600, 0.5, 0.5)).toEqual([
      0, 0,
    ]);
  });
});

describe("pulseData", () => {
  it("is all zeros without a click", () => {
    const out = new Float32Array(MAX_PULSES * 4).fill(7);
    expect([...pulseData([], out)].every((value) => value === 0)).toBe(true);
  });

  it("writes the center, the width and the strength of each ripple", () => {
    const out = pulseData([{ age: 0 }, { age: 1 }], new Float32Array(MAX_PULSES * 4));
    expect(out[0]).toBeCloseTo(0.05, 5);
    expect(out[1]).toBeCloseTo(0.14, 5);
    expect(out[2]).toBeCloseTo(0, 5);
    expect(out[4]).toBeCloseTo(1.1, 5);
    expect(out[6]).toBeGreaterThan(0);
    expect(out[8]).toBe(0);
  });

  it("fades out at the end of its life", () => {
    const out = pulseData([{ age: PULSE_SECONDS }], new Float32Array(MAX_PULSES * 4));
    expect(out[2]).toBeCloseTo(0, 5);
  });
});

describe("resolveScheme", () => {
  it.each([
    ["dark", null, false, "dark"],
    ["light", "dark", true, "light"],
    ["", "dark", false, "dark"],
    ["", "light", true, "light"],
    ["normal", "auto", true, "dark"],
    ["", null, false, "light"],
  ])("style %j, data-theme %j, prefers dark %j is %s", (style, theme, prefersDark, expected) => {
    expect(resolveScheme(style, theme, prefersDark)).toBe(expected);
  });
});

describe("the shaders", () => {
  it("are GLSL ES 3.00 and know how many ripples there are", () => {
    expect(VERTEX_SHADER.startsWith("#version 300 es")).toBe(true);
    expect(FRAGMENT_SHADER.startsWith("#version 300 es")).toBe(true);
    expect(FRAGMENT_SHADER).toContain(`uPulses[${MAX_PULSES}]`);
    expect(FRAGMENT_SHADER).not.toContain("${");
  });
});
