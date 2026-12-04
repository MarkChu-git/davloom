import { act, cleanup, render } from "@testing-library/react";
import * as stylex from "@stylexjs/stylex";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LightRays, createRaysRenderer, type RaysGL } from "./LightRays";
import {
  FRAME_INTERVAL_MS,
  MAX_LEAN,
  NO_POINTER,
  STATIC_TIME,
  UNIFORM_NAMES,
  rayUniforms,
  DEFAULTS,
} from "./rays";

// ---------------------------------------------------------------------------------------------
const extra = stylex.create({ mark: { opacity: 0.5 } });

// Fakes. happy-dom has no WebGL, no layout and no animation frames, so each test builds the world
// the component asks about and drives it by hand.

/** A stand-in for a GL object: the component never looks inside one. */
const handle = () => Object.create(null);

class FakeGl implements RaysGL {
  readonly VERTEX_SHADER = 35633;
  readonly FRAGMENT_SHADER = 35632;
  readonly ARRAY_BUFFER = 34962;
  readonly STATIC_DRAW = 35044;
  readonly FLOAT = 5126;
  readonly TRIANGLES = 4;
  readonly COMPILE_STATUS = 35713;
  readonly LINK_STATUS = 35714;

  calls: string[] = [];
  uniforms: Record<string, number[]> = {};
  viewports: number[][] = [];
  draws = 0;
  failCompile = false;
  failLink = false;
  noShader = false;
  noProgram = false;
  noBuffer = false;

  count = (name: string) => this.calls.filter((call) => call === name).length;
  uniform = (name: string) => this.uniforms[name] ?? [];

  createShader = (type: number) => {
    this.calls.push("createShader");
    return this.noShader ? null : Object.assign(handle(), { type });
  };
  shaderSource = () => void this.calls.push("shaderSource");
  compileShader = () => void this.calls.push("compileShader");
  getShaderParameter = () => !this.failCompile;
  deleteShader = () => void this.calls.push("deleteShader");
  createProgram = () => {
    this.calls.push("createProgram");
    return this.noProgram ? null : handle();
  };
  attachShader = () => void this.calls.push("attachShader");
  linkProgram = () => void this.calls.push("linkProgram");
  getProgramParameter = () => !this.failLink;
  deleteProgram = () => void this.calls.push("deleteProgram");
  useProgram = () => void this.calls.push("useProgram");
  createBuffer = () => {
    this.calls.push("createBuffer");
    return this.noBuffer ? null : handle();
  };
  bindBuffer = () => void this.calls.push("bindBuffer");
  bufferData = () => void this.calls.push("bufferData");
  deleteBuffer = () => void this.calls.push("deleteBuffer");
  getAttribLocation = () => 0;
  enableVertexAttribArray = () => void this.calls.push("enableVertexAttribArray");
  vertexAttribPointer = () => void this.calls.push("vertexAttribPointer");
  getUniformLocation = (_program: WebGLProgram, name: string) => Object.assign(handle(), { name });
  viewport = (x: number, y: number, w: number, h: number) => void this.viewports.push([x, y, w, h]);
  // A uniform the compiler removed has a null location, and setting it does nothing.
  private set = (location: { name: string } | null, values: number[]) => {
    if (location !== null) this.uniforms[location.name] = values;
  };
  uniform1f = (location: { name: string } | null, x: number) => this.set(location, [x]);
  uniform2f = (location: { name: string } | null, x: number, y: number) =>
    this.set(location, [x, y]);
  uniform3f = (location: { name: string } | null, x: number, y: number, z: number) =>
    this.set(location, [x, y, z]);
  drawArrays = () => void (this.draws += 1);
}

class FakeObserver {
  static all: FakeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;
  constructor(readonly callback: (entries: { isIntersecting: boolean }[]) => void) {
    FakeObserver.all.push(this);
  }
  observe = (target: Element) => void this.observed.push(target);
  disconnect = () => void (this.disconnected = true);
  fire = (isIntersecting = true) => act(() => this.callback([{ isIntersecting }]));
}
class FakeResizeObserver extends FakeObserver {}
class FakeIntersectionObserver extends FakeObserver {}

class FakeMedia {
  listeners = new Set<() => void>();
  constructor(public matches: boolean) {}
  addEventListener = (_type: string, listener: () => void) => void this.listeners.add(listener);
  removeEventListener = (_type: string, listener: () => void) =>
    void this.listeners.delete(listener);
  set = (matches: boolean) => {
    this.matches = matches;
    act(() => this.listeners.forEach((listener) => listener()));
  };
}

interface World {
  gl: FakeGl;
  motion: FakeMedia;
  dark: FakeMedia;
  frames: Map<number, (now: number) => void>;
  canceled: number[];
  getContext: ReturnType<typeof vi.fn>;
  computedColor: { value: string };
  box: { width: number; height: number };
  /** Runs the animation frame that is waiting, at this time. */
  tick: (now: number) => void;
  intersection: () => FakeIntersectionObserver;
  resize: () => FakeResizeObserver;
}

const original = {
  getContext: Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext"),
  clientWidth: Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "clientWidth"),
  clientHeight: Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "clientHeight"),
  rect: Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getBoundingClientRect"),
};

const restore = (target: object, name: string, descriptor: PropertyDescriptor | undefined) => {
  if (descriptor === undefined) Reflect.deleteProperty(target, name);
  else Object.defineProperty(target, name, descriptor);
};

const BOX = { width: 800, height: 400 };

const build = (options: { gl?: FakeGl | null; reduced?: boolean; dark?: boolean } = {}): World => {
  FakeObserver.all = [];
  const gl = options.gl === undefined ? new FakeGl() : options.gl;
  const motion = new FakeMedia(options.reduced ?? false);
  const dark = new FakeMedia(options.dark ?? true);
  const frames = new Map<number, (now: number) => void>();
  const canceled: number[] = [];
  const computedColor = { value: "rgb(241, 241, 241)" };
  const box = { ...BOX };
  const getContext = vi.fn(() => gl);
  let next = 0;

  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    value: getContext,
    configurable: true,
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "clientWidth", {
    get: () => box.width,
    configurable: true,
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "clientHeight", {
    get: () => box.height,
    configurable: true,
  });
  Object.defineProperty(HTMLCanvasElement.prototype, "getBoundingClientRect", {
    value: () => ({ left: 100, top: 50, width: 400, height: 200 }),
    configurable: true,
  });
  vi.stubGlobal("devicePixelRatio", 2);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  vi.stubGlobal("matchMedia", (query: string) =>
    query.includes("reduced-motion") ? motion : dark,
  );
  vi.stubGlobal("requestAnimationFrame", (callback: (now: number) => void) => {
    next += 1;
    frames.set(next, callback);
    return next;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    canceled.push(id);
    frames.delete(id);
  });
  vi.stubGlobal("getComputedStyle", () => ({ color: computedColor.value }));

  return {
    gl: gl ?? new FakeGl(),
    motion,
    dark,
    frames,
    canceled,
    getContext,
    computedColor,
    box,
    tick: (now) => {
      const [id, callback] = [...frames.entries()][0] ?? [];
      if (id === undefined || callback === undefined) throw new Error("no frame is waiting");
      frames.delete(id);
      act(() => callback(now));
    },
    intersection: () => {
      const found = FakeObserver.all.find((o) => o instanceof FakeIntersectionObserver);
      if (found === undefined) throw new Error("no IntersectionObserver");
      return found;
    },
    resize: () => {
      const found = FakeObserver.all.find((o) => o instanceof FakeResizeObserver);
      if (found === undefined) throw new Error("no ResizeObserver");
      return found;
    },
  };
};

const canvasOf = (container: HTMLElement) => {
  const canvas = container.querySelector("canvas");
  if (canvas === null) throw new Error("no canvas");
  return canvas;
};

beforeEach(() => {
  document.documentElement.removeAttribute("style");
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  restore(HTMLCanvasElement.prototype, "getContext", original.getContext);
  restore(HTMLCanvasElement.prototype, "clientWidth", original.clientWidth);
  restore(HTMLCanvasElement.prototype, "clientHeight", original.clientHeight);
  restore(HTMLCanvasElement.prototype, "getBoundingClientRect", original.rect);
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});

const pointerAt = (x: number, y: number) =>
  act(() => void window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y })));

// ---------------------------------------------------------------------------------------------

describe("the prerender", () => {
  it("renders a decorative canvas and touches neither window nor WebGL", () => {
    const html = renderToString(<LightRays className="hero-rays" />);
    expect(html).toMatch(/^<canvas /);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("hero-rays");
  });
});

describe("the WebGL layer", () => {
  it("builds one program and one triangle, and draws with every uniform", () => {
    const gl = new FakeGl();
    const renderer = createRaysRenderer(gl);
    expect(renderer).not.toBeNull();
    expect(gl.count("createShader")).toBe(2);
    expect(gl.count("linkProgram")).toBe(1);
    expect(gl.count("bufferData")).toBe(1);
    expect(gl.count("deleteProgram")).toBe(0);
    const size = { width: 640, height: 320 };
    const uniforms = rayUniforms(DEFAULTS, size, NO_POINTER, 1.5, [0.1, 0.2, 0.3], "dark");
    renderer?.draw(uniforms, size);
    expect(gl.viewports).toEqual([[0, 0, 640, 320]]);
    expect(gl.draws).toBe(1);
    for (const name of UNIFORM_NAMES) expect(gl.uniform(name), name).toEqual([...uniforms[name]]);
    expect(gl.uniform("u_color")).toEqual([0.1, 0.2, 0.3]);
    expect(gl.uniform("u_axis")).toEqual([0, 1]);
    renderer?.dispose();
    expect(gl.count("deleteProgram")).toBe(1);
    expect(gl.count("deleteBuffer")).toBe(1);
    expect(gl.count("deleteShader")).toBe(2);
  });

  it.each<[string, (gl: FakeGl) => void]>([
    ["no shader can be created", (gl) => (gl.noShader = true)],
    ["a shader does not compile", (gl) => (gl.failCompile = true)],
    ["no program can be created", (gl) => (gl.noProgram = true)],
    ["no buffer can be created", (gl) => (gl.noBuffer = true)],
    ["the program does not link", (gl) => (gl.failLink = true)],
  ])("answers null and leaves nothing behind when %s", (_name, break_) => {
    const gl = new FakeGl();
    break_(gl);
    expect(createRaysRenderer(gl)).toBeNull();
    expect(gl.draws).toBe(0);
    // Every object it made is released.
    expect(gl.count("deleteProgram")).toBe(gl.count("createProgram") - (gl.noProgram ? 1 : 0));
    expect(gl.count("deleteBuffer")).toBe(gl.count("createBuffer") - (gl.noBuffer ? 1 : 0));
  });

  it("skips a uniform the compiler removed", () => {
    const gl = new FakeGl();
    gl.getUniformLocation = () => null;
    const renderer = createRaysRenderer(gl);
    const size = { width: 10, height: 10 };
    expect(() =>
      renderer?.draw(rayUniforms(DEFAULTS, size, NO_POINTER, 0, [1, 1, 1], "dark"), size),
    ).not.toThrow();
  });
});

describe("without WebGL", () => {
  it("shows a still fan of CSS gradients, still decorative, and throws nothing", () => {
    build({ gl: null });
    const { container } = render(
      <LightRays origin="top-left" rayLength={0.7} className="mine" raysColor="rgb(1, 2, 3)" />,
    );
    expect(container.querySelector("canvas")).toBeNull();
    const fan = container.firstElementChild;
    expect(fan?.tagName).toBe("DIV");
    expect(fan?.getAttribute("aria-hidden")).toBe("true");
    expect(fan?.className).toContain("mine");
    const style = fan?.getAttribute("style") ?? "";
    expect(style).toContain("conic-gradient");
    expect(style).toContain("8% -12%");
    expect(style).toContain("radial-gradient(ellipse 70% 81%");
    expect(style).toContain("color: rgb(1, 2, 3)");
  });

  it("falls back to the theme's color and takes the caller's class and styles", () => {
    build({ gl: null });
    const { container } = render(<LightRays />);
    expect(container.firstElementChild?.getAttribute("style") ?? "").not.toContain("color: rgb");
  });

  it("falls back when the shader does not compile", () => {
    const gl = new FakeGl();
    gl.failCompile = true;
    build({ gl });
    const { container } = render(<LightRays />);
    expect(container.querySelector("canvas")).toBeNull();
    expect(container.firstElementChild?.tagName).toBe("DIV");
  });
});

describe("drawing", () => {
  it("takes every prop, the caller's styles and class included", () => {
    const world = build();
    const { container } = render(
      <LightRays
        origin="bottom-center"
        rayLength={2}
        intensity={0.5}
        speed={0}
        flicker={0.5}
        raysColor="rgb(10, 20, 30)"
        followPointer={false}
        className="extra"
        xstyle={extra.mark}
      />,
    );
    expect(canvasOf(container).className).toContain("extra");
    expect(world.gl.uniform("u_axis")).toEqual([0, -1]);
    expect(world.gl.uniform("u_length")).toEqual([2]);
    expect(world.gl.uniform("u_flicker")).toEqual([0.5]);
    expect(world.gl.uniform("u_alpha")[0]).toBeCloseTo(0.25, 10);
  });

  it("creates a premultiplied-alpha context and draws a first frame at the capped ratio", () => {
    const world = build();
    const { container } = render(<LightRays />);
    const canvas = canvasOf(container);
    expect(world.getContext).toHaveBeenCalledWith(
      "webgl",
      expect.objectContaining({ alpha: true, premultipliedAlpha: true }),
    );
    expect(canvas.getAttribute("aria-hidden")).toBe("true");
    // 800 x 400 CSS pixels at a ratio of 2 is drawn at 1.5.
    expect([canvas.width, canvas.height]).toEqual([1200, 600]);
    expect(world.gl.draws).toBe(1);
    expect(world.gl.viewports.at(-1)).toEqual([0, 0, 1200, 600]);
    expect(world.gl.uniform("u_aspect")).toEqual([2]);
    expect(world.gl.uniform("u_alpha")[0]).toBeCloseTo(0.4, 10);
    expect(world.gl.uniform("u_lean")).toEqual([0]);
    expect(world.gl.uniform("u_time")).toEqual([STATIC_TIME]);
  });

  it("runs the loop only while it is on screen", () => {
    const world = build();
    render(<LightRays />);
    expect(world.frames.size).toBe(0);
    world.intersection().fire(true);
    expect(world.frames.size).toBe(1);
    world.intersection().fire(false);
    expect(world.frames.size).toBe(0);
    expect(world.canceled).toHaveLength(1);
    world.intersection().fire(true);
    world.intersection().fire(true);
    // A second "visible" does not start a second loop.
    expect(world.frames.size).toBe(1);
  });

  it("draws about 40 frames a second and advances the pattern at its speed", () => {
    const world = build();
    render(<LightRays speed={2} />);
    world.intersection().fire(true);
    const drawn = world.gl.draws;
    world.tick(1000);
    expect(world.gl.draws).toBe(drawn + 1);
    expect(world.gl.uniform("u_time")[0]).toBeCloseTo(STATIC_TIME, 10);
    world.tick(1000 + FRAME_INTERVAL_MS / 2);
    expect(world.gl.draws).toBe(drawn + 1);
    world.tick(1000 + FRAME_INTERVAL_MS);
    expect(world.gl.draws).toBe(drawn + 2);
    expect(world.gl.uniform("u_time")[0]).toBeCloseTo(
      STATIC_TIME + (FRAME_INTERVAL_MS / 1000) * 2,
      10,
    );
    // A long pause does not make the pattern jump.
    world.tick(60_000);
    expect(world.gl.uniform("u_time")[0]).toBeCloseTo(
      STATIC_TIME + (FRAME_INTERVAL_MS / 1000) * 2 + 0.2,
      10,
    );
  });

  it("pauses in a hidden tab and resumes when it shows", () => {
    const world = build();
    render(<LightRays />);
    world.intersection().fire(true);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(world.frames.size).toBe(0);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(world.frames.size).toBe(1);
  });

  it("redraws at once when the box is resized", () => {
    const world = build();
    const { container } = render(<LightRays />);
    const canvas = canvasOf(container);
    world.box.width = 400;
    world.box.height = 400;
    act(() => world.resize().callback([{ isIntersecting: true }]));
    expect([canvas.width, canvas.height]).toEqual([600, 600]);
    expect(world.gl.viewports.at(-1)).toEqual([0, 0, 600, 600]);
    expect(world.gl.uniform("u_aspect")).toEqual([1]);
    expect(world.resize().observed).toEqual([canvas]);
  });

  it("takes new props: redraws a still frame at once, and a moving one on its next frame", () => {
    const world = build({ reduced: true });
    const { rerender } = render(<LightRays />);
    const first = world.gl.draws;
    rerender(<LightRays intensity={1} origin="left" />);
    expect(world.gl.draws).toBeGreaterThan(first);
    expect(world.gl.uniform("u_alpha")[0]).toBeCloseTo(0.5, 10);
    expect(world.gl.uniform("u_axis")).toEqual([1, 0]);

    const moving = build();
    const view = render(<LightRays />);
    moving.intersection().fire(true);
    view.rerender(<LightRays rayLength={0.5} />);
    moving.tick(100);
    expect(moving.gl.uniform("u_length")).toEqual([0.5]);
  });
});

/** Eases for far longer than the time constant, in frames of 25 ms. */
const settle = (world: World, from: number): number => {
  let now = from;
  for (let i = 0; i < 100; i += 1) {
    now += 25;
    world.tick(now);
  }
  return now;
};

describe("steering", () => {
  it("leans toward the pointer by at most 12 degrees, easing there", () => {
    const world = build();
    render(<LightRays />);
    world.intersection().fire(true);
    world.tick(0);
    expect(world.gl.uniform("u_lean")).toEqual([0]);
    // The box's right edge, at its vertical middle.
    pointerAt(500, 150);
    world.tick(25);
    const first = world.gl.uniform("u_lean")[0] ?? 0;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(MAX_LEAN * 0.2);
    settle(world, 25);
    expect(world.gl.uniform("u_lean")[0]).toBeCloseTo(MAX_LEAN, 4);
    // Far outside the box is clamped to the same lean.
    pointerAt(90_000, -90_000);
    settle(world, 5000);
    expect(world.gl.uniform("u_lean")[0]).toBeCloseTo(MAX_LEAN, 4);
    // The haze moves with it.
    expect(world.gl.uniform("u_source")[0]).toBeCloseTo(1.05, 3);
    pointerAt(100, 150);
    settle(world, 10_000);
    expect(world.gl.uniform("u_lean")[0]).toBeCloseTo(-MAX_LEAN, 4);
  });

  it("stays straight down when it does not follow the pointer", () => {
    const world = build();
    render(<LightRays followPointer={false} />);
    world.intersection().fire(true);
    pointerAt(500, 150);
    settle(world, 0);
    expect(world.gl.uniform("u_lean")).toEqual([0]);
  });

  it("draws one still frame, ignoring the pointer, when motion is reduced", () => {
    const world = build({ reduced: true });
    render(<LightRays />);
    world.intersection().fire(true);
    expect(world.frames.size).toBe(0);
    pointerAt(500, 150);
    expect(world.gl.uniform("u_lean")).toEqual([0]);
    expect(world.gl.uniform("u_time")).toEqual([STATIC_TIME]);
    const drawn = world.gl.draws;
    // Becoming visible or hidden does not draw again; it is the same frame.
    world.intersection().fire(false);
    expect(world.gl.draws).toBe(drawn + 1);
  });

  it("starts and stops the loop when the motion preference changes", () => {
    const world = build({ reduced: true });
    render(<LightRays />);
    world.intersection().fire(true);
    expect(world.frames.size).toBe(0);
    world.motion.set(false);
    expect(world.frames.size).toBe(1);
    world.tick(0);
    pointerAt(500, 150);
    world.tick(100);
    expect(world.gl.uniform("u_lean")[0]).toBeGreaterThan(0);
    world.motion.set(true);
    expect(world.frames.size).toBe(0);
    expect(world.gl.uniform("u_lean")).toEqual([0]);
    expect(world.gl.uniform("u_time")).toEqual([STATIC_TIME]);
  });
});

describe("the color", () => {
  it("takes the theme's color, tinted white on a dark page", () => {
    const world = build();
    document.documentElement.setAttribute("data-theme", "dark");
    render(<LightRays />);
    const color = world.gl.uniform("u_color");
    expect(color).toHaveLength(3);
    expect(color.every((value) => value > 0.95 && value <= 1)).toBe(true);
  });

  it("follows the scheme when the page changes it, and when the browser does", async () => {
    const world = build({ dark: true });
    render(<LightRays />);
    const dark = world.gl.uniform("u_color");
    const darkAlpha = world.gl.uniform("u_alpha")[0] ?? 0;
    // The page picks the light scheme: the theme's text color turns near black.
    world.computedColor.value = "rgb(17, 17, 17)";
    document.documentElement.style.colorScheme = "light";
    await act(async () => {
      await Promise.resolve();
    });
    const light = world.gl.uniform("u_color");
    expect(light[2]).toBeGreaterThan(light[0] ?? 1);
    expect(light[0]).toBeLessThan((dark[0] ?? 0) - 0.3);
    expect(world.gl.uniform("u_alpha")[0]).toBeLessThan(darkAlpha);

    // With no choice made, the browser's scheme rules.
    document.documentElement.style.colorScheme = "";
    world.computedColor.value = "rgb(241, 241, 241)";
    world.dark.set(true);
    expect(world.gl.uniform("u_color")[0]).toBeCloseTo(dark[0] ?? 0, 10);
    expect(world.gl.uniform("u_alpha")[0]).toBeCloseTo(darkAlpha, 10);
  });

  it("falls back to white or a blue-gray when the computed color cannot be read", () => {
    const world = build({ dark: false });
    world.computedColor.value = "oklch(0.5 0.1 200)";
    render(<LightRays />);
    const veil = world.gl.uniform("u_color");
    expect(veil[2]).toBeGreaterThan(veil[0] ?? 1);
    world.computedColor.value = "oklch(0.5 0.1 200)";
    world.dark.set(true);
    expect(world.gl.uniform("u_color").every((value) => value > 0.95)).toBe(true);
  });

  it("uses a color the caller gives as it is, and goes back to the theme when it is removed", () => {
    const world = build();
    world.computedColor.value = "rgb(255, 0, 0)";
    const { rerender } = render(<LightRays raysColor="rgb(255, 0, 0)" />);
    expect(world.gl.uniform("u_color")).toEqual([1, 0, 0]);
    world.computedColor.value = "rgb(241, 241, 241)";
    rerender(<LightRays />);
    expect(world.gl.uniform("u_color")[1]).toBeGreaterThan(0.9);
  });
});

describe("losing the context", () => {
  it("stops, and starts again with fresh objects when the context is restored", () => {
    const world = build();
    const { container } = render(<LightRays />);
    const canvas = canvasOf(container);
    world.intersection().fire(true);
    const lost = new Event("webglcontextlost", { cancelable: true });
    act(() => void canvas.dispatchEvent(lost));
    // preventDefault is what lets the browser restore the context.
    expect(lost.defaultPrevented).toBe(true);
    expect(world.frames.size).toBe(0);
    const drawn = world.gl.draws;
    // Nothing is drawn while it is lost, whatever happens to the box or the page.
    act(() => world.resize().callback([{ isIntersecting: true }]));
    world.motion.set(true);
    world.motion.set(false);
    expect(world.gl.draws).toBe(drawn);
    const shaders = world.gl.count("createShader");
    act(() => void canvas.dispatchEvent(new Event("webglcontextrestored")));
    expect(world.gl.count("createShader")).toBe(shaders + 2);
    expect(world.gl.draws).toBe(drawn + 1);
    expect(world.frames.size).toBe(1);
  });

  it("falls back to CSS when the context cannot be rebuilt", () => {
    const world = build();
    const { container } = render(<LightRays />);
    const canvas = canvasOf(container);
    act(() => void canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true })));
    world.gl.failCompile = true;
    act(() => void canvas.dispatchEvent(new Event("webglcontextrestored")));
    expect(container.querySelector("canvas")).toBeNull();
    expect(container.firstElementChild?.tagName).toBe("DIV");
  });
});

describe("unmounting", () => {
  it("cancels the frame, disconnects the observers, removes listeners and deletes GL objects", () => {
    const world = build();
    const { container, unmount } = render(<LightRays />);
    const canvas = canvasOf(container);
    world.intersection().fire(true);
    expect(world.frames.size).toBe(1);
    const removed: string[] = [];
    const removeWindow = vi.spyOn(window, "removeEventListener");
    const removeDocument = vi.spyOn(document, "removeEventListener");
    const removeCanvas = vi.spyOn(canvas, "removeEventListener");
    unmount();
    removeWindow.mock.calls.forEach(([type]) => removed.push(`window:${type}`));
    removeDocument.mock.calls.forEach(([type]) => removed.push(`document:${type}`));
    removeCanvas.mock.calls.forEach(([type]) => removed.push(`canvas:${type}`));
    expect(removed).toEqual(
      expect.arrayContaining([
        "window:pointermove",
        "document:visibilitychange",
        "canvas:webglcontextlost",
        "canvas:webglcontextrestored",
      ]),
    );
    expect(world.frames.size).toBe(0);
    expect(FakeObserver.all.every((observer) => observer.disconnected)).toBe(true);
    expect(world.motion.listeners.size).toBe(0);
    expect(world.dark.listeners.size).toBe(0);
    expect(world.gl.count("deleteProgram")).toBe(1);
    expect(world.gl.count("deleteBuffer")).toBe(1);
    expect(world.gl.count("deleteShader")).toBe(2);
    // Later pointer moves or restored visibility do nothing.
    const drawn = world.gl.draws;
    pointerAt(500, 150);
    expect(world.gl.draws).toBe(drawn);
  });

  it("unmounts cleanly while lost and before the first frame", () => {
    const world = build();
    const { container, unmount } = render(<LightRays />);
    act(
      () =>
        void canvasOf(container).dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
    );
    expect(() => unmount()).not.toThrow();
    // A lost context has no objects left to delete.
    expect(world.gl.count("deleteProgram")).toBe(0);
  });
});
