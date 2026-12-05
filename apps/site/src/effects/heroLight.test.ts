import { describe, expect, it } from "vitest";
import {
  AIM_SECONDS,
  FIRST_STEP,
  FRAGMENT_SHADER,
  INTRO_SECONDS,
  MAX_DPR,
  MAX_LEAN,
  MAX_PIXELS,
  MAX_RIPPLES,
  MAX_STEP,
  REDUCED_DRIFT,
  RIPPLE_SECONDS,
  SOURCE_RISE,
  VERTEX_SHADER,
  WHITE,
  aimTarget,
  approachShadow,
  bufferSize,
  driftRate,
  easeAim,
  easeOutCubic,
  frameDelta,
  initialScene,
  introReveal,
  locatePointer,
  parseColor,
  resolveScheme,
  rippleProgress,
  sourcePosition,
  startRipple,
  stepScene,
  type Pointer,
  type Scene,
  type SceneInput,
} from "./heroLight";

const near = (actual: readonly number[], expected: readonly number[], digits = 6) => {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, digits));
};

describe("parseColor", () => {
  const accepted: [string, readonly number[]][] = [
    ["#fff", [1, 1, 1]],
    ["#000", [0, 0, 0]],
    ["#f00", [1, 0, 0]],
    ["#0f0", [0, 1, 0]],
    ["#00f", [0, 0, 1]],
    ["#abc", [0xaa / 255, 0xbb / 255, 0xcc / 255]],
    ["#ABC", [0xaa / 255, 0xbb / 255, 0xcc / 255]],
    ["#f2f4ff", [0xf2 / 255, 0xf4 / 255, 0xff / 255]],
    ["#6B7385", [0x6b / 255, 0x73 / 255, 0x85 / 255]],
    ["  #6b7385  ", [0x6b / 255, 0x73 / 255, 0x85 / 255]],
    ["#000000", [0, 0, 0]],
    ["#ffffff", [1, 1, 1]],
    ["rgb(255, 0, 0)", [1, 0, 0]],
    ["rgb(0,128,255)", [0, 128 / 255, 1]],
    ["RGB(10, 20, 30)", [10 / 255, 20 / 255, 30 / 255]],
    ["rgb(10 20 30)", [10 / 255, 20 / 255, 30 / 255]],
    ["rgb(10 20 30 / 50%)", [10 / 255, 20 / 255, 30 / 255]],
    ["rgba(10, 20, 30, 0.5)", [10 / 255, 20 / 255, 30 / 255]],
    ["rgba(10,20,30,.5)", [10 / 255, 20 / 255, 30 / 255]],
    ["rgba(10, 20, 30, 50%)", [10 / 255, 20 / 255, 30 / 255]],
    ["rgb(100%, 0%, 50%)", [1, 0, 0.5]],
    ["rgb(12.5, 0, 0)", [12.5 / 255, 0, 0]],
    ["rgb(300, -20, 0)", [1, 0, 0]],
    ["rgb(150%, 0%, 0%)", [1, 0, 0]],
    ["rgb(+5, 0, 0)", [5 / 255, 0, 0]],
  ];
  it.each(accepted)("reads %s", (input, expected) => {
    near(parseColor(input), expected);
  });

  const invalid = [
    "",
    "   ",
    "red",
    "transparent",
    "#",
    "#ff",
    "#ffff",
    "#fffff",
    "#fffffff",
    "#12345g",
    "#ggg",
    "ffffff",
    "rgb()",
    "rgb(1, 2)",
    "rgb(1, 2, 3, 4, 5)",
    "rgb(a, b, c)",
    "rgb(1, 2, x)",
    "rgb(1, 2, 3, nope)",
    "rgb(1 2 3 / )x",
    "hsl(0, 100%, 50%)",
    "rgb(1, 2, 3",
    "rgb 1, 2, 3)",
    "rgb(1,, 2)",
    "rgb(1e2, 0, 0)",
  ];
  it.each(invalid)("falls back to white for %j", (input) => {
    expect(parseColor(input)).toEqual(WHITE);
  });

  it("returns channels within 0 and 1 for any hex digits", () => {
    for (let n = 0; n < 4096; n += 37) {
      const hex = `#${n.toString(16).padStart(3, "0")}`;
      for (const channel of parseColor(hex)) {
        expect(channel).toBeGreaterThanOrEqual(0);
        expect(channel).toBeLessThanOrEqual(1);
      }
    }
  });

  it("agrees between the short and the long hex forms", () => {
    for (const digits of ["000", "123", "9af", "fed", "0b7", "fff"]) {
      const long = digits
        .split("")
        .map((digit) => digit + digit)
        .join("");
      expect(parseColor(`#${digits}`)).toEqual(parseColor(`#${long}`));
    }
  });
});

describe("bufferSize", () => {
  const table: [string, number, number, number, number, number][] = [
    ["a small box at 1x", 400, 300, 1, 400, 300],
    ["a small box at 2x", 400, 300, 2, 800, 600],
    ["a ratio above the cap is capped at 2", 400, 300, 3, 800, 600],
    ["a ratio of 1.5", 400, 300, 1.5, 600, 450],
    ["a ratio below 1 is kept", 400, 300, 0.5, 200, 150],
    ["fractions are floored", 100.7, 50.9, 1, 100, 50],
    ["a zero ratio counts as 1", 400, 300, 0, 400, 300],
    ["a negative ratio counts as 1", 400, 300, -2, 400, 300],
    ["a NaN ratio counts as 1", 400, 300, Number.NaN, 400, 300],
    ["an infinite ratio is capped", 400, 300, Number.POSITIVE_INFINITY, 400, 300],
    ["a tiny box is at least 1 pixel", 0.2, 0.2, 1, 1, 1],
  ];
  it.each(table)("%s", (_name, cssWidth, cssHeight, dpr, width, height) => {
    expect(bufferSize(cssWidth, cssHeight, dpr)).toEqual({ width, height });
  });

  it.each([
    [0, 100],
    [100, 0],
    [-5, 100],
    [100, -5],
    [Number.NaN, 100],
    [100, Number.NaN],
    [Number.POSITIVE_INFINITY, 100],
  ])("has no buffer for a %s by %s box", (width, height) => {
    expect(bufferSize(width, height, 1)).toEqual({ width: 0, height: 0 });
  });

  it("scales a big box down to the pixel budget and keeps its shape", () => {
    const size = bufferSize(2560, 1440, 2);
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_PIXELS);
    expect(size.width * size.height).toBeGreaterThan(MAX_PIXELS * 0.99);
    expect(size.width / size.height).toBeCloseTo(2560 / 1440, 2);
  });

  it("keeps the budget for a table of sizes and ratios", () => {
    for (const width of [1, 37, 390, 1280, 1920, 3840, 7000]) {
      for (const height of [1, 50, 844, 736, 1200, 2160, 5000]) {
        for (const dpr of [0.75, 1, 1.25, 2, 2.625, 3, 4]) {
          const size = bufferSize(width, height, dpr);
          const ratio = Math.min(dpr, MAX_DPR);
          expect(size.width * size.height).toBeLessThanOrEqual(MAX_PIXELS);
          expect(size.width).toBeGreaterThanOrEqual(1);
          expect(size.height).toBeGreaterThanOrEqual(1);
          expect(size.width).toBeLessThanOrEqual(Math.max(1, width * ratio));
          expect(size.height).toBeLessThanOrEqual(Math.max(1, height * ratio));
        }
      }
    }
  });

  it("does not shrink a box that fits the budget, even exactly", () => {
    expect(bufferSize(1200, 1000, 1)).toEqual({ width: 1200, height: 1000 });
    expect(bufferSize(1600, 1500, 1)).toEqual({ width: 1600, height: 1500 });
    expect(bufferSize(1600, 1500, 1).width * 1500).toBe(MAX_PIXELS);
    expect(bufferSize(1601, 1500, 1).width).toBeLessThan(1601);
  });
});

describe("the source", () => {
  it.each([
    [1280, 800, 640, -160],
    [390, 844, 195, -168.8],
    [100, 100, 50, -20],
    [0, 0, 0, -0],
  ])("sits above the middle of a %s by %s box", (width, height, x, y) => {
    const source = sourcePosition(width, height);
    expect(source.x).toBeCloseTo(x);
    expect(source.y).toBeCloseTo(y);
  });

  it("rises 20% of the height above the top edge", () => {
    expect(SOURCE_RISE).toBe(0.2);
  });
});

describe("easing", () => {
  const table: [number, number][] = [
    [0, 0],
    [0.25, 1 - 0.75 ** 3],
    [0.5, 0.875],
    [0.75, 1 - 0.25 ** 3],
    [1, 1],
    [-1, 0],
    [2, 1],
    [Number.NaN, 0],
  ];
  it.each(table)("easeOutCubic(%s) is %s", (t, expected) => {
    expect(easeOutCubic(t)).toBeCloseTo(expected);
  });

  it("is monotonic and fast at first", () => {
    let previous = 0;
    for (let i = 1; i <= 100; i++) {
      const value = easeOutCubic(i / 100);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });

  it("reveals the intro over 1.8 seconds", () => {
    expect(INTRO_SECONDS).toBe(1.8);
    expect(introReveal(0)).toBe(0);
    expect(introReveal(0.9)).toBeCloseTo(0.875);
    expect(introReveal(1.8)).toBe(1);
    expect(introReveal(5)).toBe(1);
  });
});

describe("aim easing", () => {
  it("does not move without a step and reaches the target without overshoot", () => {
    expect(easeAim(0.3, 0, 0)).toBe(0.3);
    let value = 0;
    for (let i = 0; i < 600; i++) {
      value = easeAim(value, 0.1, 1 / 60);
      expect(value).toBeLessThanOrEqual(0.1 + 1e-12);
    }
    expect(value).toBeCloseTo(0.1, 6);
  });

  it("closes 63% of the gap in one time constant", () => {
    expect(AIM_SECONDS).toBe(0.2);
    expect(easeAim(0, 1, AIM_SECONDS)).toBeCloseTo(1 - Math.exp(-1), 10);
  });

  it("is the same however the time is cut into frames", () => {
    let coarse = 0;
    for (let i = 0; i < 6; i++) coarse = easeAim(coarse, 1, 1 / 30);
    let fine = 0;
    for (let i = 0; i < 12; i++) fine = easeAim(fine, 1, 1 / 60);
    expect(fine).toBeCloseTo(coarse, 10);
  });

  it("ignores a negative step", () => {
    expect(easeAim(0.2, 1, -3)).toBeCloseTo(0.2, 12);
  });

  it.each([
    [{ x: 0.5, y: 0.5, inside: true }, 0],
    [{ x: 1, y: 0.5, inside: true }, MAX_LEAN],
    [{ x: 0, y: 0.5, inside: true }, -MAX_LEAN],
    [{ x: 0.75, y: 0.1, inside: true }, MAX_LEAN / 2],
    [{ x: 2, y: 0.5, inside: true }, MAX_LEAN],
    [{ x: 0.9, y: 0.5, inside: false }, 0],
    [null, 0],
  ] satisfies [Pointer | null, number][])("aims for %j at %s", (pointer, expected) => {
    expect(aimTarget(pointer)).toBeCloseTo(expected);
  });
});

describe("the pointer's shadow", () => {
  it("fades in over 0.25 s and out over 0.5 s", () => {
    expect(approachShadow(0, 1, 0.25)).toBeCloseTo(1);
    expect(approachShadow(0, 1, 0.125)).toBeCloseTo(0.5);
    expect(approachShadow(1, 0, 0.5)).toBeCloseTo(0);
    expect(approachShadow(1, 0, 0.25)).toBeCloseTo(0.5);
  });

  it("stays within 0 and 1 and holds its target", () => {
    expect(approachShadow(0.9, 1, 10)).toBe(1);
    expect(approachShadow(0.1, 0, 10)).toBe(0);
    expect(approachShadow(1, 1, 0.1)).toBe(1);
    expect(approachShadow(0, 0, 0.1)).toBe(0);
    expect(approachShadow(0.4, 1, -1)).toBe(0.4);
    expect(approachShadow(0.4, 0, -1)).toBe(0.4);
  });
});

describe("frameDelta", () => {
  const table: [number | null, number, number][] = [
    [null, 12345, FIRST_STEP],
    [1000, 1016, 0.016],
    [1000, 1000, 0],
    [1000, 1050, 0.05],
    [1000, 1051, MAX_STEP],
    [1000, 60000, MAX_STEP],
    [1000, 900, 0],
  ];
  it.each(table)("from %s to %s takes %s s", (previous, now, expected) => {
    expect(frameDelta(previous, now)).toBeCloseTo(expected);
  });

  it("never exceeds 0.05 s", () => {
    for (let gap = -100; gap < 100000; gap += 997) {
      const dt = frameDelta(0, gap);
      expect(dt).toBeGreaterThanOrEqual(0);
      expect(dt).toBeLessThanOrEqual(0.05);
    }
  });
});

describe("the drift", () => {
  it("runs at 35% under reduced motion and at full speed otherwise, and never at 0", () => {
    expect(REDUCED_DRIFT).toBe(0.35);
    expect(driftRate(false)).toBe(1);
    expect(driftRate(true)).toBe(0.35);
  });
});

const named = (value: string | null) => (value === "light" || value === "dark" ? value : null);

describe("resolveScheme", () => {
  type Row = [string | null | undefined, string | null | undefined, boolean, "light" | "dark"];
  const table: Row[] = [
    // The inline color-scheme wins over everything.
    ["light", "dark", true, "light"],
    ["dark", "light", false, "dark"],
    ["light", null, true, "light"],
    ["dark", null, false, "dark"],
    [" Dark ", "light", false, "dark"],
    ["LIGHT", "dark", true, "light"],
    // Without a usable inline value, data-theme decides.
    ["", "dark", false, "dark"],
    ["", "light", true, "light"],
    [null, "dark", false, "dark"],
    [undefined, "light", true, "light"],
    ["light dark", "dark", false, "dark"],
    ["normal", "light", true, "light"],
    ["auto", " Dark", false, "dark"],
    // Then the media query.
    ["", "", true, "dark"],
    ["", "", false, "light"],
    [null, null, true, "dark"],
    [undefined, undefined, false, "light"],
    ["light dark", "auto", true, "dark"],
    ["light dark", "system", false, "light"],
    ["", "unknown", true, "dark"],
  ];
  it.each(table)(
    "inline %j, data-theme %j, prefers dark %s is %s",
    (inline, theme, dark, scheme) => {
      expect(resolveScheme(inline, theme, dark)).toBe(scheme);
    },
  );

  it("is a model of the three-step order for every combination", () => {
    const values = ["light", "dark", "", null, "other"] as const;
    for (const inline of values) {
      for (const theme of values) {
        for (const prefersDark of [true, false]) {
          const expected = named(inline) ?? named(theme) ?? (prefersDark ? "dark" : "light");
          expect(resolveScheme(inline, theme, prefersDark)).toBe(expected);
        }
      }
    }
  });
});

describe("locatePointer", () => {
  const rect = { left: 100, top: 50, width: 200, height: 100 };
  const table: [number, number, number, number, boolean][] = [
    [100, 50, 0, 0, true],
    [300, 150, 1, 1, true],
    [200, 100, 0.5, 0.5, true],
    [99, 100, -0.005, 0.5, false],
    [301, 100, 1.005, 0.5, false],
    [200, 49, 0.5, -0.01, false],
    [200, 151, 0.5, 1.01, false],
    [0, 0, -0.5, -0.5, false],
  ];
  it.each(table)("puts (%s, %s) at (%s, %s), inside %s", (cx, cy, x, y, inside) => {
    const located = locatePointer(cx, cy, rect);
    expect(located.x).toBeCloseTo(x);
    expect(located.y).toBeCloseTo(y);
    expect(located.inside).toBe(inside);
  });

  it("puts nothing inside an empty box", () => {
    expect(locatePointer(5, 5, { left: 0, top: 0, width: 0, height: 10 }).inside).toBe(false);
    expect(locatePointer(5, 5, { left: 0, top: 0, width: 10, height: 0 }).inside).toBe(false);
  });
});

const calm: SceneInput = { dt: 1 / 60, aimTarget: 0, shadowWanted: false };

const run = (scene: Scene, frames: number, input: SceneInput, reduced: boolean): Scene => {
  let current = scene;
  for (let i = 0; i < frames; i++) current = stepScene(current, input, reduced);
  return current;
};

const at = (clock: number, ripples: readonly number[]): Scene => ({
  ...initialScene(false),
  clock,
  ripples,
});

describe("ripples", () => {
  it("starts one at the clock's time", () => {
    expect(startRipple(at(3, []), false).ripples).toEqual([3]);
  });

  it("keeps up to four, then replaces the oldest", () => {
    expect(MAX_RIPPLES).toBe(4);
    let scene = at(0, []);
    const starts: number[] = [];
    for (let i = 0; i < 9; i++) {
      scene = startRipple({ ...scene, clock: i * 0.1 }, false);
      starts.push(i * 0.1);
      expect(scene.ripples).toEqual(starts.slice(-4));
      expect(scene.ripples.length).toBeLessThanOrEqual(4);
    }
  });

  it("starts none under reduced motion", () => {
    const scene = at(1, []);
    expect(startRipple(scene, true)).toBe(scene);
    expect(startRipple(scene, true).ripples).toEqual([]);
  });

  it("expires after 2 seconds", () => {
    expect(RIPPLE_SECONDS).toBe(2);
    const early = stepScene(at(0, [0]), { ...calm, dt: 0.05 }, false);
    expect(early.ripples).toEqual([0]);
    const born = at(0, [0]);
    const late = run(born, 39, { ...calm, dt: 0.05 }, false);
    expect(late.clock).toBeCloseTo(1.95);
    expect(late.ripples).toEqual([0]);
    const gone = stepScene(late, { ...calm, dt: 0.05 }, false);
    expect(gone.clock).toBeCloseTo(2);
    expect(gone.ripples).toEqual([]);
  });

  it("expires the oldest first and keeps the newer ones", () => {
    const scene = run(at(0, [0, 0.5, 1]), 41, { ...calm, dt: 0.05 }, false);
    expect(scene.clock).toBeCloseTo(2.05);
    expect(scene.ripples).toEqual([0.5, 1]);
  });

  it("reports progress by slot, with -1 for a free slot", () => {
    near(rippleProgress(at(1, [])), [-1, -1, -1, -1]);
    near(rippleProgress(at(1, [0])), [0.5, -1, -1, -1]);
    near(rippleProgress(at(1.5, [0.5, 1.5])), [0.5, 0, -1, -1]);
    near(rippleProgress(at(2, [0, 0.5, 1, 1.5])), [1, 0.75, 0.5, 0.25]);
  });

  it("clamps progress to 0 and 1", () => {
    near(rippleProgress(at(0, [1])), [0, -1, -1, -1]);
    near(rippleProgress(at(9, [0])), [1, -1, -1, -1]);
  });

  it("is a model: whatever the clicks and frames, 4 at most and none older than 2 s", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    let scene = initialScene(false);
    const started: number[] = [];
    for (let step = 0; step < 2000; step++) {
      if (random() < 0.06) {
        scene = startRipple(scene, false);
        started.push(scene.clock);
      }
      scene = stepScene(scene, { ...calm, dt: random() * 0.06 }, false);
      expect(scene.ripples.length).toBeLessThanOrEqual(MAX_RIPPLES);
      for (const start of scene.ripples) expect(scene.clock - start).toBeLessThan(RIPPLE_SECONDS);
      const expected = started.filter((start) => scene.clock - start < RIPPLE_SECONDS).slice(-4);
      expect(scene.ripples).toEqual(expected);
    }
  });
});

describe("stepScene", () => {
  it("starts at rest, with the intro still to come unless motion is reduced", () => {
    expect(initialScene(false)).toEqual({
      clock: 0,
      drift: 0,
      intro: 0,
      aim: 0,
      shadow: 0,
      ripples: [],
    });
    expect(initialScene(true).intro).toBe(INTRO_SECONDS);
  });

  it("advances the drift in every case, and the reduced drift is 35% of the normal one", () => {
    for (const reduced of [false, true]) {
      let scene = initialScene(reduced);
      let previous = scene.drift;
      for (let i = 0; i < 300; i++) {
        scene = stepScene(scene, calm, reduced);
        expect(scene.drift).toBeGreaterThan(previous);
        previous = scene.drift;
      }
    }
    const normal = run(initialScene(false), 120, calm, false);
    const slow = run(initialScene(true), 120, calm, true);
    expect(normal.drift).toBeCloseTo(2, 6);
    expect(slow.drift).toBeCloseTo(0.7, 6);
    expect(slow.drift / normal.drift).toBeCloseTo(0.35, 6);
    expect(slow.clock).toBeCloseTo(normal.clock, 6);
  });

  it("clamps one frame to 0.05 s", () => {
    const scene = stepScene(initialScene(false), { ...calm, dt: 30 }, false);
    expect(scene.clock).toBe(MAX_STEP);
    expect(scene.drift).toBe(MAX_STEP);
    const negative = stepScene(initialScene(false), { ...calm, dt: -5 }, false);
    expect(negative.clock).toBe(0);
    const broken = stepScene(initialScene(false), { ...calm, dt: Number.NaN }, false);
    expect(broken.clock).toBe(0);
    expect(broken.drift).toBe(0);
  });

  it("plays the intro for 1.8 seconds and then holds it", () => {
    let scene = initialScene(false);
    expect(introReveal(scene.intro)).toBe(0);
    scene = run(scene, 18, { ...calm, dt: 0.05 }, false);
    expect(scene.intro).toBeCloseTo(0.9);
    expect(introReveal(scene.intro)).toBeCloseTo(0.875);
    scene = run(scene, 18, { ...calm, dt: 0.05 }, false);
    expect(scene.intro).toBeCloseTo(INTRO_SECONDS);
    scene = run(scene, 50, calm, false);
    expect(scene.intro).toBe(INTRO_SECONDS);
    expect(introReveal(scene.intro)).toBe(1);
  });

  it("has no intro under reduced motion", () => {
    const scene = run(initialScene(true), 5, calm, true);
    expect(introReveal(scene.intro)).toBe(1);
  });

  it("raises the shadow while the pointer is inside and lowers it after", () => {
    const inside: SceneInput = { dt: 0.05, aimTarget: 0, shadowWanted: true };
    let scene = run(initialScene(false), 5, inside, false);
    expect(scene.shadow).toBeCloseTo(1);
    scene = run(scene, 5, { ...inside, shadowWanted: false }, false);
    expect(scene.shadow).toBeCloseTo(0.5);
    scene = run(scene, 5, { ...inside, shadowWanted: false }, false);
    expect(scene.shadow).toBeCloseTo(0, 12);
  });

  it("casts no shadow under reduced motion", () => {
    const scene = run(initialScene(true), 20, { dt: 0.05, aimTarget: 0, shadowWanted: true }, true);
    expect(scene.shadow).toBe(0);
  });

  it("eases the aim toward its target and back", () => {
    let scene = run(initialScene(false), 120, { ...calm, aimTarget: 0.1 }, false);
    expect(scene.aim).toBeCloseTo(0.1, 3);
    scene = run(scene, 120, { ...calm, aimTarget: 0 }, false);
    expect(Math.abs(scene.aim)).toBeLessThan(1e-3);
  });

  it("does not change its input", () => {
    const scene = initialScene(false);
    const frozen = JSON.stringify(scene);
    stepScene(scene, calm, false);
    startRipple(scene, false);
    expect(JSON.stringify(scene)).toBe(frozen);
  });
});

describe("the shaders", () => {
  it("are GLSL ES 3.00 and declare every uniform the component sets", () => {
    expect(VERTEX_SHADER.startsWith("#version 300 es")).toBe(true);
    expect(FRAGMENT_SHADER.startsWith("#version 300 es")).toBe(true);
    for (const name of [
      "uRes",
      "uSource",
      "uPointer",
      "uInk",
      "uDark",
      "uTime",
      "uReach",
      "uStrength",
      "uReveal",
      "uLean",
      "uShadow",
      "uRipples[MAX_RIPPLES]",
    ]) {
      expect(FRAGMENT_SHADER).toContain(name);
    }
    expect(VERTEX_SHADER).toContain("aCorner");
  });

  it("use screen-space derivatives to soften the edges of the shafts", () => {
    expect(FRAGMENT_SHADER).toContain("fwidth");
  });

  it("write a premultiplied color: no channel above the alpha", () => {
    expect(FRAGMENT_SHADER).toContain("clamp(color + vec3(grain) * step(0.001, body), 0.0, alpha)");
  });

  it("leave no unresolved template placeholder", () => {
    expect(FRAGMENT_SHADER).not.toContain("${");
    expect(FRAGMENT_SHADER).toContain(`#define MAX_RIPPLES ${MAX_RIPPLES}`);
  });
});
