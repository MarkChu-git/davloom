/* oxlint-disable typescript/no-unsafe-type-assertion -- the fakes stand in for browser objects */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LightRays, type LightRaysProps } from "./LightRays";

// happy-dom has no WebGL, no layout and no animation frames, so each test builds the world the
// component asks about and drives it by hand.

/** A stand-in for a GL object: the component never looks inside one. */
const object = () => Object.create(null);

const COMPILE_STATUS = 1;
const LINK_STATUS = 2;
const ACTIVE_UNIFORMS = 3;

const UNIFORMS = [
  "uResolution",
  "uScale",
  "uTime",
  "uSource",
  "uAim",
  "uReach",
  "uColor",
  "uSpread",
  "uLength",
  "uFade",
  "uSaturation",
  "uPulsating",
  "uNoise",
  "uDistortion",
  "uDensity",
  "uSharpness",
  "uGlow",
  "uHaze",
  "uAtmosphere",
  "uIntensity",
  "uShadow",
  "uPulses[0]",
  "uIntro",
  "uLight",
  "uOpacity",
];

interface Gl {
  [method: string]: unknown;
  failCompile: boolean;
  failLink: boolean;
  noShader: boolean;
  noProgram: boolean;
  lost: boolean;
  uniforms: Record<string, number[]>;
  draws: number;
  deleted: string[];
}

let gl: Gl;
let contexts: number;
let canvasContext: () => unknown;
let frames: Map<number, FrameRequestCallback>;
let frameId: number;
let now: number;
let prefersDark: boolean;
let prefersReduced: boolean;
let mediaListeners: Map<string, Set<() => void>>;
let resizes: (() => void)[];
let intersections: ((entries: { isIntersecting: boolean }[]) => void)[];
let rect: { left: number; top: number; width: number; height: number };

const makeGl = (): Gl => {
  const state: Gl = {
    failCompile: false,
    failLink: false,
    noShader: false,
    noProgram: false,
    lost: false,
    uniforms: {},
    draws: 0,
    deleted: [],
    VERTEX_SHADER: 10,
    FRAGMENT_SHADER: 11,
    COMPILE_STATUS,
    LINK_STATUS,
    ACTIVE_UNIFORMS,
    TRIANGLES: 4,
    COLOR_BUFFER_BIT: 16384,
  };
  const record = (location: { name: string } | null, ...values: number[]) => {
    if (location !== null) state.uniforms[location.name] = values;
  };
  Object.assign(state, {
    createShader: () => (state.noShader ? null : object()),
    shaderSource: () => undefined,
    compileShader: () => undefined,
    getShaderParameter: () => !state.failCompile,
    getShaderInfoLog: () => "compile log",
    deleteShader: () => state.deleted.push("shader"),
    createProgram: () => (state.noProgram ? null : object()),
    attachShader: () => undefined,
    linkProgram: () => undefined,
    getProgramParameter: (_: unknown, name: number) =>
      name === ACTIVE_UNIFORMS ? UNIFORMS.length + 1 : !state.failLink,
    getProgramInfoLog: () => "link log",
    deleteProgram: () => state.deleted.push("program"),
    // The last index has no uniform, as the API allows.
    getActiveUniform: (_: unknown, index: number) =>
      UNIFORMS[index] === undefined ? null : { name: UNIFORMS[index] },
    getUniformLocation: (_: unknown, name: string) => ({ name: name.replace(/\[0\]$/, "") }),
    createVertexArray: () => object(),
    deleteVertexArray: () => state.deleted.push("vao"),
    isContextLost: () => state.lost,
    viewport: () => undefined,
    clearColor: () => undefined,
    clear: () => undefined,
    useProgram: () => undefined,
    bindVertexArray: () => undefined,
    uniform1f: record,
    uniform2f: record,
    uniform3f: record,
    uniform4f: record,
    uniform4fv: (location: { name: string } | null, values: Float32Array) => {
      if (location !== null) state.uniforms[location.name] = [...values];
    },
    drawArrays: () => {
      state.draws += 1;
    },
  });
  return state;
};

/** Runs the animation frames that were asked for, `ms` later than the last. */
const tick = (ms = 16) => {
  now += ms;
  const due = [...frames.values()];
  frames.clear();
  act(() => due.forEach((callback) => callback(now)));
};

const run = (ms: number, step = 16) => {
  for (let elapsed = 0; elapsed < ms; elapsed += step) tick(step);
};

const fire = (target: EventTarget, type: string, props: Record<string, unknown> = {}) =>
  act(() => {
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  });

const uniform = (name: string) => gl.uniforms[name] ?? [];

const mount = (props: LightRaysProps = {}) => render(<LightRays {...props} />);

beforeEach(() => {
  gl = makeGl();
  contexts = 0;
  canvasContext = () => gl;
  frames = new Map();
  frameId = 0;
  now = 1000;
  prefersDark = true;
  prefersReduced = false;
  mediaListeners = new Map();
  resizes = [];
  intersections = [];
  rect = { left: 0, top: 0, width: 800, height: 600 };

  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frameId += 1;
    frames.set(frameId, callback);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        get matches() {
          return query.includes("reduced-motion") ? prefersReduced : prefersDark;
        },
        addEventListener: (_: string, listener: () => void) => {
          const listeners = mediaListeners.get(query) ?? new Set();
          listeners.add(listener);
          mediaListeners.set(query, listeners);
        },
        removeEventListener: (_: string, listener: () => void) =>
          mediaListeners.get(query)?.delete(listener),
      }) as unknown as MediaQueryList,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resizes.push(callback);
      }
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersections.push(callback);
      }
      observe = () => undefined;
      disconnect = () => undefined;
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => {
    contexts += 1;
    return canvasContext();
  }) as never);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () =>
      ({
        ...rect,
        right: rect.left + rect.width,
        bottom: rect.top + rect.height,
        x: rect.left,
        y: rect.top,
      }) as DOMRect,
  );
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  document.documentElement.removeAttribute("style");
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("LightRays", () => {
  it("is a hidden canvas in a box that the pointer passes through, with the class it is given", () => {
    const { container } = mount({ className: "hero-rays" });
    const box = container.firstElementChild as HTMLElement;
    expect(box.classList.contains("hero-rays")).toBe(true);
    const canvas = box.querySelector("canvas");
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
  });

  it("draws, sizing its buffer to the box and the screen", () => {
    const { container } = mount();
    run(64);
    expect(gl.draws).toBeGreaterThan(0);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.width).toBeGreaterThan(0);
    expect(canvas.width / canvas.height).toBeCloseTo(800 / 600, 1);
    expect(uniform("uResolution")).toEqual([canvas.width, canvas.height]);
    expect(uniform("uSource")).toEqual([400, -120]);
    expect(uniform("uReach")).toEqual([800]);
  });

  it("resizes its buffer when the box changes", () => {
    const { container } = mount();
    run(32);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    const before = canvas.width;
    rect = { ...rect, width: 400, height: 300 };
    act(() => resizes.forEach((callback) => callback()));
    run(32);
    expect(canvas.width).toBeLessThan(before);
    expect(uniform("uSource")).toEqual([200, -60]);
  });

  it("opens from nothing, and at once when it is told not to", () => {
    mount();
    tick();
    expect(uniform("uIntro")[0]).toBeLessThan(1);
    cleanup();
    gl = makeGl();
    mount({ intro: false });
    tick();
    expect(uniform("uIntro")[0]).toBeCloseTo(2.6, 5);
  });

  it("is light on a dark page and inked on a light one, as the page says", () => {
    prefersDark = true;
    mount({ raysColor: "#ffffff", lightColor: "#000000" });
    run(32);
    expect(uniform("uLight")).toEqual([0]);
    expect(uniform("uColor")).toEqual([1, 1, 1]);

    document.documentElement.style.colorScheme = "light";
    return vi.waitFor(() => {
      run(32);
      expect(uniform("uLight")).toEqual([1]);
      expect(uniform("uColor")).toEqual([0, 0, 0]);
    });
  });

  it("follows the browser's scheme when the page has no choice", () => {
    prefersDark = false;
    mount({ raysColor: "#ffffff", lightColor: "#000000" });
    run(32);
    expect(uniform("uLight")).toEqual([1]);
    prefersDark = true;
    act(() =>
      mediaListeners.get("(prefers-color-scheme: dark)")?.forEach((listener) => listener()),
    );
    run(32);
    expect(uniform("uLight")).toEqual([0]);
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("takes lightMode %j as given", (lightMode, expected) => {
    mount({ lightMode });
    run(32);
    expect(uniform("uLight")).toEqual([expected]);
  });

  it("passes its settings to the shader and redraws when they change", () => {
    const { rerender } = mount({ intensity: 2, rayLength: 1.5, opacity: 0.5, pulsating: true });
    run(32);
    expect(uniform("uIntensity")).toEqual([2]);
    expect(uniform("uLength")).toEqual([1.5]);
    expect(uniform("uOpacity")).toEqual([0.5]);
    expect(uniform("uPulsating")).toEqual([1]);
    rerender(<LightRays intensity={3} raysSpeed={0} />);
    run(64);
    expect(uniform("uIntensity")).toEqual([3]);
    expect(uniform("uPulsating")).toEqual([0]);
  });

  it("comes to rest when nothing moves, and wakes for a change", () => {
    const { rerender } = mount({ raysSpeed: 0, intro: false });
    run(500);
    expect(frames.size).toBe(0);
    const draws = gl.draws;
    rerender(<LightRays raysSpeed={0} intro={false} intensity={4} />);
    run(32);
    expect(gl.draws).toBeGreaterThan(draws);
    expect(uniform("uIntensity")).toEqual([4]);
  });

  it("holds still for a visitor who asks for less motion, and skips the intro", () => {
    prefersReduced = true;
    mount();
    tick(16);
    expect(uniform("uIntro")[0]).toBeCloseTo(2.6, 5);
    expect(uniform("uTime")[0]).toBe(0);
    // One picture is enough: no further frame is asked for while nothing else changes.
    const draws = gl.draws;
    run(200);
    expect(uniform("uTime")[0]).toBe(0);
    expect(gl.draws).toBe(draws);
    cleanup();
    gl = makeGl();
    prefersReduced = false;
    mount({ intro: false });
    tick(16);
    expect(uniform("uTime")[0] ?? 0).toBeGreaterThan(0);
  });

  describe("the pointer", () => {
    it("casts a shadow where it is, and takes it back when it leaves", () => {
      mount({ intro: false });
      run(32);
      expect(uniform("uShadow")[2]).toBe(0);
      fire(window, "pointermove", { clientX: 200, clientY: 100 });
      run(1200);
      const [x, y, presence] = uniform("uShadow");
      expect(x).toBeCloseTo(200, 0);
      expect(y).toBeCloseTo(100, 0);
      expect(presence).toBeGreaterThan(0.9);
      fire(document.documentElement, "pointerleave");
      run(1500);
      expect(uniform("uShadow")[2]).toBeLessThan(0.05);
    });

    it("is outside when it is beyond the box", () => {
      mount({ intro: false });
      fire(window, "pointermove", { clientX: 900, clientY: 100 });
      run(500);
      expect(uniform("uShadow")[2]).toBe(0);
    });

    it("steers the beam toward itself, and not when told not to", () => {
      mount({ intro: false, mouseInfluence: 1 });
      run(32);
      expect(uniform("uAim")).toEqual([0, 1]);
      fire(window, "pointermove", { clientX: 800, clientY: 600 });
      run(1500);
      expect(uniform("uAim")[0]).toBeGreaterThan(0.3);
      cleanup();
      gl = makeGl();
      mount({ intro: false, mouseInfluence: 1, followMouse: false });
      fire(window, "pointermove", { clientX: 800, clientY: 600 });
      run(500);
      expect(uniform("uAim")).toEqual([0, 1]);
    });

    it("casts no shadow when told not to", () => {
      mount({ intro: false, cursorShadow: false });
      fire(window, "pointermove", { clientX: 100, clientY: 100 });
      run(500);
      expect(uniform("uShadow")[2]).toBe(0);
    });

    it("sends a ripple on a click, and no more than four at once", () => {
      mount({ intro: false });
      run(32);
      for (let click = 0; click < 6; click++) {
        fire(window, "pointerdown", { clientX: 100 + click, clientY: 100 });
      }
      run(300);
      const pulses = uniform("uPulses");
      expect(pulses).toHaveLength(16);
      expect([0, 4, 8, 12].filter((index) => (pulses[index + 2] ?? 0) > 0)).toHaveLength(4);
      run(2600);
      expect(uniform("uPulses").every((value) => value === 0)).toBe(true);
    });

    it("ignores a click outside the box, a click when told not to and one under reduced motion", () => {
      mount({ intro: false });
      fire(window, "pointerdown", { clientX: 900, clientY: 100 });
      run(100);
      expect(uniform("uPulses").every((value) => value === 0)).toBe(true);
      cleanup();
      gl = makeGl();
      mount({ intro: false, clickPulse: false });
      fire(window, "pointerdown", { clientX: 100, clientY: 100 });
      run(100);
      expect(uniform("uPulses").every((value) => value === 0)).toBe(true);
      cleanup();
      gl = makeGl();
      prefersReduced = true;
      mount({ intro: false });
      fire(window, "pointerdown", { clientX: 100, clientY: 100 });
      run(100);
      expect(uniform("uPulses").every((value) => value === 0)).toBe(true);
    });

    it("lets go when a finger lifts, not when a mouse button does", () => {
      mount({ intro: false });
      fire(window, "pointermove", { clientX: 100, clientY: 100 });
      run(1200);
      fire(window, "pointerup", { pointerType: "mouse" });
      run(500);
      expect(uniform("uShadow")[2]).toBeGreaterThan(0.9);
      fire(window, "pointerup", { pointerType: "touch" });
      run(1500);
      expect(uniform("uShadow")[2]).toBeLessThan(0.05);
    });
  });

  describe("when it need not draw", () => {
    it("stops while it is scrolled out of sight, and starts again", () => {
      mount();
      run(32);
      act(() => intersections.forEach((callback) => callback([{ isIntersecting: false }])));
      run(64);
      expect(frames.size).toBe(0);
      const draws = gl.draws;
      run(64);
      expect(gl.draws).toBe(draws);
      act(() => intersections.forEach((callback) => callback([{ isIntersecting: true }])));
      run(64);
      expect(gl.draws).toBeGreaterThan(draws);
    });

    it("stops while the tab is hidden", () => {
      mount();
      run(32);
      const visibility = vi.spyOn(document, "visibilityState", "get");
      visibility.mockReturnValue("hidden");
      fire(document, "visibilitychange");
      run(64);
      expect(frames.size).toBe(0);
      visibility.mockReturnValue("visible");
      fire(document, "visibilitychange");
      run(64);
      expect(frames.size).toBeGreaterThan(0);
    });

    it("starts hidden when the tab is", () => {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      mount();
      expect(frames.size).toBe(0);
    });
  });

  describe("a failing context", () => {
    it.each([
      ["no WebGL 2", () => ((canvasContext = () => null), undefined)],
      ["a shader that does not exist", () => (gl.noShader = true)],
      ["a shader that does not compile", () => (gl.failCompile = true)],
      ["a program that does not exist", () => (gl.noProgram = true)],
      ["a program that does not link", () => (gl.failLink = true)],
    ])("draws nothing for %s, and leaves the box", (_, setup) => {
      setup();
      const { container } = mount();
      run(64);
      expect(gl.draws).toBe(0);
      expect(container.querySelector("canvas")).not.toBeNull();
    });

    it("stops drawing when the context is lost, and builds again when it is restored", () => {
      const { container } = mount();
      const canvas = container.querySelector("canvas") as HTMLCanvasElement;
      run(32);
      const lost = new Event("webglcontextlost", { cancelable: true });
      gl.lost = true;
      act(() => {
        canvas.dispatchEvent(lost);
      });
      expect(lost.defaultPrevented).toBe(true);
      run(64);
      const draws = gl.draws;
      run(64);
      expect(gl.draws).toBe(draws);
      const before = contexts;
      gl.lost = false;
      fire(canvas, "webglcontextrestored");
      run(64);
      expect(contexts).toBe(before + 1);
      expect(gl.draws).toBeGreaterThan(draws);
    });

    it("does not free what a lost context took with it", () => {
      const { unmount } = mount();
      run(32);
      gl.lost = true;
      unmount();
      expect(gl.deleted).not.toContain("program");
    });
  });

  it("lets go of everything when it goes", () => {
    const { unmount } = mount();
    run(32);
    unmount();
    expect(gl.deleted).toEqual(expect.arrayContaining(["program", "vao"]));
    expect(frames.size).toBe(0);
    const draws = gl.draws;
    fire(window, "pointermove", { clientX: 10, clientY: 10 });
    fire(window, "pointerdown", { clientX: 10, clientY: 10 });
    run(64);
    expect(gl.draws).toBe(draws);
    expect(mediaListeners.get("(prefers-color-scheme: dark)")?.size ?? 0).toBe(0);
  });
});
