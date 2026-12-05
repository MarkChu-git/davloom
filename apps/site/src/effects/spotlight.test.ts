import { describe, expect, it } from "vitest";
import {
  FADE_IN_MS,
  FADE_OUT_MS,
  INITIAL_FRAME,
  approach,
  clamp01,
  distanceToRect,
  easeToward,
  falloffStops,
  flareBrightness,
  flareScale,
  lightGradient,
  paintFrame,
  proximityStrength,
  stepFrame,
  type Frame,
  type Rect,
  type StepInput,
} from "./spotlight";

const rect: Rect = { left: 100, top: 100, width: 200, height: 100 };
const tuning = { proximity: 80, smoothing: 0.3 };
const input = (over: Partial<StepInput> = {}): StepInput => ({
  rect,
  pointer: null,
  focus: null,
  pressed: false,
  reduced: false,
  ...over,
});

const at = (x: number, y: number) => ({ x, y });

const stopsOf = (softness: number) =>
  [
    ...falloffStops("red", softness).matchAll(
      /red (\d+(?:\.\d+)?)%, transparent\) (\d+(?:\.\d+)?)%/g,
    ),
  ].map((match) => ({ alpha: Number(match[1]), at: Number(match[2]) }));

describe("clamp01", () => {
  it.each([
    [-1, 0],
    [0, 0],
    [0.4, 0.4],
    [1, 1],
    [7, 1],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0],
  ])("clamps %s to %s", (value, expected) => {
    expect(clamp01(value)).toBe(expected);
  });
});

describe("distanceToRect", () => {
  it.each([
    [{ x: 150, y: 150 }, 0],
    [{ x: 100, y: 100 }, 0],
    [{ x: 300, y: 200 }, 0],
    [{ x: 90, y: 150 }, 10],
    [{ x: 310, y: 150 }, 10],
    [{ x: 150, y: 80 }, 20],
    [{ x: 150, y: 230 }, 30],
    [{ x: 97, y: 96 }, 5],
    [{ x: 303, y: 204 }, Math.hypot(3, 4)],
  ])("measures %j as %s", (point, expected) => {
    expect(distanceToRect(point, rect)).toBeCloseTo(expected);
  });
});

describe("proximityStrength", () => {
  it.each([
    [{ x: 200, y: 150 }, 80, 1],
    [{ x: 100, y: 150 }, 80, 1],
    [{ x: 60, y: 150 }, 80, 0.25],
    [{ x: 20, y: 150 }, 80, 0],
    [{ x: 0, y: 150 }, 80, 0],
    [{ x: 99, y: 150 }, 0, 0],
    [{ x: 99, y: 150 }, -5, 0],
    [{ x: 150, y: 150 }, 0, 1],
    [{ x: 99, y: 150 }, Number.NaN, 0],
  ])("answers %j with proximity %s as %s", (point, proximity, expected) => {
    expect(proximityStrength(point, rect, proximity)).toBeCloseTo(expected);
  });

  it("falls off monotonically and quadratically with the distance", () => {
    let previous = 1;
    for (let d = 0; d <= 80; d += 4) {
      const strength = proximityStrength({ x: 100 - d, y: 150 }, rect, 80);
      expect(strength).toBeLessThanOrEqual(previous);
      expect(strength).toBeCloseTo((1 - d / 80) ** 2);
      previous = strength;
    }
  });
});

describe("approach", () => {
  it.each([
    [0, 1, 50, 100, 320, 0.5],
    [0, 1, 500, 100, 320, 1],
    [1, 0, 160, 100, 320, 0.5],
    [1, 0, 1000, 100, 320, 0],
    [0.5, 0.5, 100, 100, 320, 0.5],
    [0, 1, 10, 0, 320, 1],
    [1, 0, 10, 100, 0, 0],
    [0, 1, -50, 100, 320, 0],
    [0.2, 0.6, 20, 100, 320, 0.4],
  ])("moves %s toward %s in %s ms (rise %s, fall %s) to %s", (c, t, dt, rise, fall, expected) => {
    expect(approach(c, t, dt, rise, fall)).toBeCloseTo(expected);
  });

  it("fades in faster than it fades out", () => {
    expect(approach(0, 1, 50, FADE_IN_MS, FADE_OUT_MS)).toBeGreaterThan(
      1 - approach(1, 0, 50, FADE_IN_MS, FADE_OUT_MS),
    );
  });
});

describe("easeToward", () => {
  it.each([
    [0, 100, 0, 16, 100],
    [0, 100, -1, 16, 100],
    [0, 100, 0.5, 1000 / 60, 50],
    [0, 100, 0.5, 2000 / 60, 75],
    [0, 100, 0.5, 0, 0],
    [0, 100, 0.5, -10, 0],
    [0, 100, 0.5, 100000, 100],
    [0, 100, 0.3, 1000 / 60, 70],
    [100, 0, 0.5, 1000 / 60, 50],
    [99.98, 100, 0.9, 1000 / 60, 100],
  ])("eases %s toward %s with smoothing %s over %s ms to %s", (c, t, s, dt, expected) => {
    expect(easeToward(c, t, s, dt)).toBeCloseTo(expected);
  });

  it("gives the same position whatever the frame rate", () => {
    let fine = 0;
    for (let i = 0; i < 8; i++) fine = easeToward(fine, 100, 0.5, 1000 / 240);
    let coarse = 0;
    for (let i = 0; i < 4; i++) coarse = easeToward(coarse, 100, 0.5, 1000 / 120);
    expect(fine).toBeCloseTo(coarse, 6);
  });

  it("treats smoothing 1 as the slowest allowed, never frozen", () => {
    expect(easeToward(0, 100, 1, 1000 / 60)).toBeGreaterThan(0);
  });
});

describe("flare", () => {
  it.each([
    [0, 1, 1],
    [1, 1.2, 1.7],
    [0.5, 1.1, 1.35],
    [-3, 1, 1],
    [9, 1.2, 1.7],
  ])("at %s the light is %sx wide and %sx bright", (flare, scale, brightness) => {
    expect(flareScale(flare)).toBeCloseTo(scale);
    expect(flareBrightness(flare)).toBeCloseTo(brightness);
  });
});

describe("stepFrame", () => {
  it("stays dark and settled with no pointer", () => {
    const { next, active } = stepFrame(INITIAL_FRAME, input(), 16, tuning);
    expect(next).toEqual(INITIAL_FRAME);
    expect(active).toBe(false);
  });

  it("stays dark when the pointer is out of reach", () => {
    const { next, active } = stepFrame(INITIAL_FRAME, input({ pointer: at(0, 0) }), 16, tuning);
    expect(next.presence).toBe(0);
    expect(active).toBe(false);
  });

  it("starts at the pointer, not at the stale position", () => {
    const stale: Frame = { x: 5, y: 5, presence: 0, flare: 0 };
    const { next, active } = stepFrame(stale, input({ pointer: at(250, 120) }), 16, tuning);
    expect(next.x).toBe(150);
    expect(next.y).toBe(20);
    expect(next.presence).toBeCloseTo(16 / FADE_IN_MS);
    expect(active).toBe(true);
  });

  it("fades in over 100 ms and then rests", () => {
    let frame: Frame = INITIAL_FRAME;
    let active = true;
    let elapsed = 0;
    while (active && elapsed < 1000) {
      ({ next: frame, active } = stepFrame(frame, input({ pointer: at(200, 150) }), 10, tuning));
      elapsed += 10;
    }
    expect(frame.presence).toBe(1);
    // Ten 10 ms steps of 0.1 may leave a rounding crumb, which one more step clears.
    expect(elapsed).toBeGreaterThanOrEqual(FADE_IN_MS);
    expect(elapsed).toBeLessThanOrEqual(FADE_IN_MS + 10);
    expect(active).toBe(false);
  });

  it("fades out over 320 ms where it is when the pointer leaves", () => {
    let frame: Frame = { x: 80, y: 40, presence: 1, flare: 0 };
    let active = true;
    let elapsed = 0;
    while (active && elapsed < 1000) {
      ({ next: frame, active } = stepFrame(frame, input(), 16, tuning));
      elapsed += 16;
    }
    expect(frame).toEqual({ x: 80, y: 40, presence: 0, flare: 0 });
    expect(elapsed).toBe(FADE_OUT_MS);
  });

  it("lights the card from just outside its box, weaker the farther away", () => {
    const near = stepFrame(INITIAL_FRAME, input({ pointer: at(90, 150) }), 1000, tuning).next;
    const far = stepFrame(INITIAL_FRAME, input({ pointer: at(40, 150) }), 1000, tuning).next;
    expect(near.presence).toBeCloseTo((1 - 10 / 80) ** 2);
    expect(far.presence).toBeCloseTo((1 - 60 / 80) ** 2);
    expect(near.presence).toBeGreaterThan(far.presence);
  });

  it("eases the light toward a moving pointer", () => {
    const lit: Frame = { x: 50, y: 50, presence: 1, flare: 0 };
    const { next, active } = stepFrame(lit, input({ pointer: at(250, 150) }), 1000 / 60, tuning);
    expect(next.x).toBeCloseTo(50 + 100 * 0.7);
    expect(next.y).toBeCloseTo(50);
    expect(active).toBe(true);
  });

  it("settles on the pointer", () => {
    let frame: Frame = { x: 50, y: 50, presence: 1, flare: 0 };
    let active = true;
    let frames = 0;
    while (active && frames < 500) {
      ({ next: frame, active } = stepFrame(frame, input({ pointer: at(250, 170) }), 16, tuning));
      frames++;
    }
    expect(frame).toEqual({ x: 150, y: 70, presence: 1, flare: 0 });
    expect(active).toBe(false);
    expect(frames).toBeLessThan(100);
  });

  it("follows exactly with smoothing 0", () => {
    const lit: Frame = { x: 0, y: 0, presence: 1, flare: 0 };
    const { next, active } = stepFrame(lit, input({ pointer: at(220, 130) }), 16, {
      ...tuning,
      smoothing: 0,
    });
    expect(next).toMatchObject({ x: 120, y: 30 });
    expect(active).toBe(false);
  });

  it("follows exactly and instantly with reduced motion", () => {
    const { next, active } = stepFrame(
      { x: 0, y: 0, presence: 0.4, flare: 0 },
      input({ pointer: at(220, 130), pressed: true, reduced: true }),
      16,
      tuning,
    );
    expect(next).toEqual({ x: 120, y: 30, presence: 1, flare: 1 });
    expect(active).toBe(false);
  });

  it("turns off at once with reduced motion", () => {
    const { next } = stepFrame(
      { x: 10, y: 10, presence: 1, flare: 1 },
      input({ reduced: true }),
      16,
      tuning,
    );
    expect(next).toEqual({ x: 10, y: 10, presence: 0, flare: 0 });
  });

  it("flares while pressed and relaxes in 280 ms", () => {
    let frame: Frame = { x: 10, y: 10, presence: 1, flare: 0 };
    frame = stepFrame(frame, input({ pointer: at(110, 110), pressed: true }), 1000, tuning).next;
    expect(frame.flare).toBe(1);
    let active = true;
    let elapsed = 0;
    while (active && elapsed < 1000) {
      ({ next: frame, active } = stepFrame(frame, input({ pointer: at(110, 110) }), 14, tuning));
      elapsed += 14;
    }
    expect(frame.flare).toBe(0);
    expect(elapsed).toBe(280);
  });

  it("centers on the focused element with full presence, ignoring the pointer", () => {
    const { next } = stepFrame(
      INITIAL_FRAME,
      input({ pointer: at(0, 0), focus: at(180, 120) }),
      1000,
      tuning,
    );
    expect(next).toEqual({ x: 80, y: 20, presence: 1, flare: 0 });
  });

  it("holds the light where it was when only the fade is left", () => {
    const { next } = stepFrame({ x: 7, y: 8, presence: 0.5, flare: 0 }, input(), 16, tuning);
    expect(next.x).toBe(7);
    expect(next.y).toBe(8);
    expect(next.presence).toBeLessThan(0.5);
  });
});

describe("paintFrame", () => {
  const look = { size: 240, intensity: 0.15, borderGlow: 0.6 };

  it.each([
    [{ x: 12.345, y: 6.789, presence: 0, flare: 0 }, look, 12.35, 6.79, 240, 0, 144, 0],
    [{ x: 0, y: 0, presence: 1, flare: 0 }, look, 0, 0, 240, 0.15, 144, 0.6],
    [{ x: 0, y: 0, presence: 0.5, flare: 0 }, look, 0, 0, 240, 0.075, 144, 0.3],
    [{ x: 0, y: 0, presence: 1, flare: 1 }, look, 0, 0, 288, 0.255, 172.8, 1],
    [{ x: 0, y: 0, presence: 1, flare: 0 }, { ...look, intensity: 9 }, 0, 0, 240, 1, 144, 0.6],
    [
      { x: 0, y: 0, presence: 1, flare: 0 },
      { ...look, size: -5, borderGlow: -1 },
      0,
      0,
      0,
      0.15,
      0,
      0,
    ],
  ])("paints %j", (frame, tuned, x, y, fillRadius, fillOpacity, edgeRadius, edgeOpacity) => {
    expect(paintFrame(frame, tuned)).toEqual({
      x,
      y,
      fillRadius,
      fillOpacity,
      edgeRadius,
      edgeOpacity,
    });
  });
});

describe("falloffStops", () => {
  it.each([0, 0.3, 0.7, 1, 5, -2])(
    "fades from solid to nothing, never rising (softness %s)",
    (s) => {
      const stops = stopsOf(s);
      expect(stops[0]).toEqual({ alpha: 100, at: 0 });
      expect(stops.at(-1)).toEqual({ alpha: 0, at: 100 });
      for (let i = 1; i < stops.length; i++) {
        expect(stops[i]?.alpha).toBeLessThanOrEqual(stops[i - 1]?.alpha ?? 0);
        expect(stops[i]?.at).toBeGreaterThan(stops[i - 1]?.at ?? 0);
      }
    },
  );

  it("keeps the middle solid when it is not soft and feathers sooner when it is", () => {
    const hard = stopsOf(0);
    const soft = stopsOf(1);
    expect(hard[4]?.alpha).toBe(100);
    expect(soft[4]?.alpha).toBeLessThan(100);
    for (let i = 0; i < hard.length; i++) {
      expect(soft[i]?.alpha).toBeLessThanOrEqual(hard[i]?.alpha ?? 0);
    }
  });

  it("honors the number of steps", () => {
    expect(falloffStops("red", 0.5, 4).split("color-mix(")).toHaveLength(6);
  });
});

describe("lightGradient", () => {
  it("centers a circle on the variables, with fallbacks", () => {
    const css = lightGradient("var(--c)", 0.7, { x: "--a", y: "--b", radius: "--r" }, 240);
    expect(css).toMatch(
      /^radial-gradient\(circle var\(--r, 240px\) at var\(--a, 50%\) var\(--b, 50%\), /,
    );
    expect(css).toContain("color-mix(in srgb, var(--c) 100%, transparent) 0%");
  });
});
