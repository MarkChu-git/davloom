import { act, cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeroLight } from "./HeroLight";
import {
  FIRST_STEP,
  INTRO_SECONDS,
  MAX_LEAN,
  MAX_PIXELS,
  MAX_RIPPLES,
  MAX_STEP,
  RIPPLE_SECONDS,
} from "./heroLight";

/** A frame clock the test advances by hand. */
let queue = new Map<number, FrameRequestCallback>();
let nextId = 1;
let clock = 1000;

const flush = (ms = 16, frames = 1) => {
  for (let i = 0; i < frames; i++) {
    clock += ms;
    const callbacks = [...queue.values()];
    queue.clear();
    act(() => {
      for (const callback of callbacks) callback(clock);
    });
  }
};

/** A WebGL2 context that records what is done to it. */
class FakeGl {
  readonly VERTEX_SHADER = 1;
  readonly FRAGMENT_SHADER = 2;
  readonly COMPILE_STATUS = 3;
  readonly LINK_STATUS = 4;
  readonly ARRAY_BUFFER = 5;
  readonly STATIC_DRAW = 6;
  readonly FLOAT = 7;
  readonly BLEND = 8;
  readonly ONE = 9;
  readonly ONE_MINUS_SRC_ALPHA = 10;
  readonly COLOR_BUFFER_BIT = 11;
  readonly TRIANGLES = 12;

  compiles = true;
  links = true;
  refuseProgram = false;
  readonly uniforms = new Map<string, number[]>();
  readonly counts = new Map<string, number>();
  readonly sources: string[] = [];
  viewports: number[][] = [];
  blend: number[] = [];
  extension: { loseContext: () => void } | null = { loseContext: vi.fn() };
  private next = 1;

  count(name: string) {
    return this.counts.get(name) ?? 0;
  }
  private bump(name: string) {
    this.counts.set(name, this.count(name) + 1);
  }
  createShader() {
    this.bump("createShader");
    return { id: this.next++ };
  }
  shaderSource(_shader: unknown, source: string) {
    this.sources.push(source);
  }
  compileShader() {}
  getShaderParameter() {
    return this.compiles;
  }
  deleteShader() {
    this.bump("deleteShader");
  }
  createProgram() {
    this.bump("createProgram");
    return this.refuseProgram ? null : { id: this.next++ };
  }
  attachShader() {}
  linkProgram() {}
  getProgramParameter() {
    return this.links;
  }
  deleteProgram() {
    this.bump("deleteProgram");
  }
  createBuffer() {
    this.bump("createBuffer");
    return { id: this.next++ };
  }
  deleteBuffer() {
    this.bump("deleteBuffer");
  }
  createVertexArray() {
    this.bump("createVertexArray");
    return { id: this.next++ };
  }
  bindVertexArray() {}
  deleteVertexArray() {
    this.bump("deleteVertexArray");
  }
  bindBuffer() {}
  bufferData() {}
  getAttribLocation() {
    return 0;
  }
  enableVertexAttribArray() {}
  vertexAttribPointer() {}
  useProgram() {}
  enable() {}
  blendFunc(source: number, destination: number) {
    this.blend = [source, destination];
  }
  getUniformLocation(_program: unknown, name: string) {
    return { name };
  }
  clearColor() {}
  clear() {
    this.bump("clear");
  }
  viewport(...args: number[]) {
    this.viewports.push(args);
  }
  uniform1f(location: { name: string }, value: number) {
    this.uniforms.set(location.name, [value]);
  }
  uniform2f(location: { name: string }, x: number, y: number) {
    this.uniforms.set(location.name, [x, y]);
  }
  uniform3f(location: { name: string }, x: number, y: number, z: number) {
    this.uniforms.set(location.name, [x, y, z]);
  }
  uniform1fv(location: { name: string }, values: Float32Array) {
    this.uniforms.set(location.name, [...values]);
  }
  drawArrays() {
    this.bump("draw");
  }
  getExtension(name: string) {
    return name === "WEBGL_lose_context" ? this.extension : null;
  }
}

let gl: FakeGl;
let contextOptions: unknown;
let supported = true;

const uniform = (name: string): number[] => {
  const value = gl.uniforms.get(name);
  if (!value) throw new Error(`uniform ${name} was never set`);
  return value;
};
const one = (name: string): number => {
  const [value] = uniform(name);
  if (value === undefined) throw new Error(`uniform ${name} has no value`);
  return value;
};
const ripples = () => uniform("uRipples");

class FakeIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds = [0];
  disconnected = false;
  constructor(readonly callback: IntersectionObserverCallback) {
    intersections.push(this);
  }
  observe() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
  disconnect() {
    this.disconnected = true;
  }
}
let intersections: FakeIntersectionObserver[] = [];
const intersect = (isIntersecting: boolean) => {
  const entry: IntersectionObserverEntry = {
    boundingClientRect: new DOMRect(),
    intersectionRatio: isIntersecting ? 1 : 0,
    intersectionRect: new DOMRect(),
    isIntersecting,
    rootBounds: null,
    target: document.body,
    time: 0,
  };
  for (const observer of intersections) {
    act(() => observer.callback([entry], observer));
  }
};

class FakeResizeObserver implements ResizeObserver {
  disconnected = false;
  constructor(readonly callback: ResizeObserverCallback) {
    resizers.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
}
let resizers: FakeResizeObserver[] = [];
const resizeTo = (width: number, height: number) => {
  const entry: ResizeObserverEntry = {
    borderBoxSize: [],
    contentBoxSize: [],
    contentRect: new DOMRect(0, 0, width, height),
    devicePixelContentBoxSize: [],
    target: document.body,
  };
  for (const observer of resizers) act(() => observer.callback([entry], observer));
};

type MediaListener = (event: MediaQueryListEvent) => void;
let queries = new Map<string, { matches: boolean; listeners: Set<MediaListener> }>();
const setQuery = (query: string, matches: boolean) => {
  queries.set(query, { matches, listeners: new Set() });
};
const REDUCED = "(prefers-reduced-motion: reduce)";
const DARK = "(prefers-color-scheme: dark)";
const stubMedia = () => {
  vi.stubGlobal("matchMedia", (query: string) => {
    const state = queries.get(query) ?? { matches: false, listeners: new Set<MediaListener>() };
    queries.set(query, state);
    return {
      get matches() {
        return state.matches;
      },
      media: query,
      addEventListener: (_: string, listener: MediaListener) => state.listeners.add(listener),
      removeEventListener: (_: string, listener: MediaListener) => state.listeners.delete(listener),
    };
  });
};
const changeQuery = (query: string, matches: boolean) => {
  const state = queries.get(query);
  if (!state) throw new Error(`no ${query}`);
  state.matches = matches;
  act(() => {
    for (const listener of state.listeners)
      listener(Object.assign(new Event("change"), { matches, media: query }));
  });
};

let rect = { left: 0, top: 0, width: 1000, height: 600 };
let hidden = false;

const pointer = (type: string, clientX: number, clientY: number, init: PointerEventInit = {}) =>
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { clientX, clientY, ...init }));
  });
const move = (x: number, y: number) => pointer("pointermove", x, y);
const press = (x: number, y: number, init: PointerEventInit = {}) =>
  pointer("pointerdown", x, y, { isPrimary: true, button: 0, ...init });

const mount = (props: Parameters<typeof HeroLight>[0] = {}) => {
  const view = render(<HeroLight {...props} />);
  const box = view.container.querySelector<HTMLElement>("[data-hero-light]");
  if (!box) throw new Error("the box is missing");
  return { ...view, box, canvas: box.querySelector("canvas") };
};
/** Mounts and runs the first frame, which is the one that has no earlier frame to measure from. */
const start = (props: Parameters<typeof HeroLight>[0] = {}) => {
  const view = mount(props);
  flush();
  return view;
};

beforeEach(() => {
  queue = new Map();
  nextId = 1;
  clock = 1000;
  intersections = [];
  resizers = [];
  queries = new Map();
  rect = { left: 0, top: 0, width: 1000, height: 600 };
  hidden = false;
  supported = true;
  contextOptions = undefined;
  gl = new FakeGl();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    queue.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    queue.delete(id);
  });
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.stubGlobal("devicePixelRatio", 1);
  stubMedia();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the fake stands in for the browser's context
    ((type: string, options?: unknown) => {
      contextOptions = [type, options];
      return supported && type === "webgl2" ? gl : null;
    }) as never,
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(rect.left, rect.top, rect.width, rect.height),
  );
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  document.documentElement.removeAttribute("style");
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "hidden");
});

describe("what it renders", () => {
  it("is a box with one canvas that the reader skips", () => {
    const { box, canvas } = mount();
    expect(box.tagName).toBe("DIV");
    expect(box.hasAttribute("data-hero-light")).toBe(true);
    expect(box.children).toHaveLength(1);
    expect(canvas).not.toBeNull();
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
    expect(box.className).not.toBe("");
    expect(canvas?.className).not.toBe("");
  });

  it("asks for a premultiplied WebGL2 context without the extras it does not use", () => {
    mount();
    expect(contextOptions).toEqual([
      "webgl2",
      {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      },
    ]);
    expect(gl.blend).toEqual([gl.ONE, gl.ONE_MINUS_SRC_ALPHA]);
  });

  it("prerenders the box without a canvas and without touching the window", () => {
    const html = renderToString(<HeroLight />);
    expect(html).toContain("data-hero-light");
    expect(html).not.toContain("canvas");
  });

  it("compiles both shaders once and releases them after linking", () => {
    mount();
    expect(gl.count("createShader")).toBe(2);
    expect(gl.count("deleteShader")).toBe(2);
    expect(gl.sources[0]).toContain("aCorner");
    expect(gl.sources[1]).toContain("outColor");
  });
});

describe("where there is no WebGL2", () => {
  it("renders the box and nothing in it, and does not throw", () => {
    supported = false;
    const { box, unmount } = mount();
    expect(box.hasAttribute("data-hero-light")).toBe(true);
    expect(box.children).toHaveLength(0);
    expect(queue.size).toBe(0);
    expect(() => unmount()).not.toThrow();
  });

  it.each([
    ["a shader that does not compile", () => (gl.compiles = false)],
    ["a program that does not link", () => (gl.links = false)],
    ["no program at all", () => (gl.refuseProgram = true)],
  ])("leaves the box empty and frees what it made for %s", (_name, breakIt) => {
    breakIt();
    const { box } = mount();
    expect(box.children).toHaveLength(0);
    expect(queue.size).toBe(0);
    expect(gl.count("createBuffer")).toBe(gl.count("deleteBuffer"));
    expect(gl.count("createProgram")).toBe(gl.count("deleteProgram") + (gl.refuseProgram ? 1 : 0));
    expect(gl.extension?.loseContext).toHaveBeenCalledTimes(1);
  });

  it("copes with a context that has no lose-context extension", () => {
    gl.compiles = false;
    gl.extension = null;
    expect(() => mount()).not.toThrow();
  });

  it("draws with none of the observers or the media queries around", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    vi.stubGlobal("ResizeObserver", undefined);
    vi.stubGlobal("MutationObserver", undefined);
    vi.stubGlobal("matchMedia", undefined);
    const { unmount } = start();
    expect(gl.count("draw")).toBe(1);
    expect(one("uDark")).toBe(0);
    expect(one("uReveal")).toBeLessThan(1);
    expect(() => unmount()).not.toThrow();
  });
});

describe("the first frame", () => {
  it("draws nothing before the browser asks for a frame, and then draws the whole picture", () => {
    mount();
    expect(gl.count("draw")).toBe(0);
    expect(queue.size).toBe(1);
    flush();
    expect(gl.count("draw")).toBe(1);
    expect(gl.count("clear")).toBe(1);
  });

  it("sizes the buffer from the box and puts the source above its top center", () => {
    const { canvas } = start();
    expect(canvas?.width).toBe(1000);
    expect(canvas?.height).toBe(600);
    expect(gl.viewports.at(-1)).toEqual([0, 0, 1000, 600]);
    expect(uniform("uRes")).toEqual([1000, 600]);
    expect(uniform("uSource")).toEqual([500, -120]);
  });

  it("passes its settings: 1.6 screens of reach, 1.5 of strength, and the dark ink", () => {
    start();
    expect(one("uReach")).toBeCloseTo(1.6);
    expect(one("uStrength")).toBeCloseTo(1.5);
    expect(one("uDark")).toBe(0);
  });

  it("takes the reach, strength and colors it is given", () => {
    setQuery(DARK, true);
    start({ color: "#ff0000", lightColor: "rgb(0, 0, 255)", reach: 2.5, strength: 0.5 });
    expect(one("uReach")).toBe(2.5);
    expect(one("uStrength")).toBe(0.5);
    expect(uniform("uInk")).toEqual([1, 0, 0]);
    expect(one("uDark")).toBe(1);
  });

  it("falls back to white for a color it cannot read", () => {
    setQuery(DARK, true);
    start({ color: "chartreuse-ish" });
    expect(uniform("uInk")).toEqual([1, 1, 1]);
  });

  it("uses its color for the silver ink too unless it is given another", () => {
    start({ color: "#00ff00" });
    expect(one("uDark")).toBe(0);
    expect(uniform("uInk")).toEqual([0, 1, 0]);
  });

  it("does not draw into a box with no size, and draws when it gets one", () => {
    rect = { left: 0, top: 0, width: 0, height: 0 };
    start();
    expect(gl.count("draw")).toBe(0);
    resizeTo(300, 200);
    flush();
    expect(uniform("uRes")).toEqual([300, 200]);
    expect(gl.count("draw")).toBe(1);
    flush();
    expect(gl.count("draw")).toBe(2);
  });
});

describe("the drift", () => {
  it("advances at every frame and the frame loop never idles", () => {
    start();
    let previous = one("uTime");
    for (let i = 0; i < 30; i++) {
      expect(queue.size).toBe(1);
      flush();
      expect(one("uTime")).toBeGreaterThan(previous);
      previous = one("uTime");
    }
  });

  it("advances at full speed in real time", () => {
    start();
    const first = one("uTime");
    flush(20, 50);
    expect(one("uTime") - first).toBeCloseTo(1, 5);
  });

  it("advances at 35% of that under reduced motion, and still advances", () => {
    setQuery(REDUCED, true);
    start();
    const first = one("uTime");
    flush(20, 50);
    const moved = one("uTime") - first;
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeCloseTo(0.35, 5);
  });

  it("clamps a long frame to 0.05 s", () => {
    start();
    const before = one("uTime");
    flush(5000);
    expect(one("uTime") - before).toBeCloseTo(MAX_STEP, 6);
  });

  it("starts the first frame with the step of one 60 Hz frame", () => {
    start();
    expect(one("uTime")).toBeCloseTo(FIRST_STEP, 6);
  });
});

describe("the intro", () => {
  it("reveals the light from nothing over 1.8 s", () => {
    mount();
    expect(gl.uniforms.has("uReveal")).toBe(false);
    flush();
    expect(one("uReveal")).toBeLessThan(0.1);
    let previous = one("uReveal");
    for (let i = 0; i < 120; i++) {
      flush(16);
      expect(one("uReveal")).toBeGreaterThanOrEqual(previous);
      previous = one("uReveal");
    }
    expect(one("uReveal")).toBe(1);
  });

  it("is over after INTRO_SECONDS and not before", () => {
    start();
    flush(50, Math.floor(INTRO_SECONDS / 0.05) - 3);
    expect(one("uReveal")).toBeLessThan(1);
    flush(50, 6);
    expect(one("uReveal")).toBe(1);
  });

  it("is already over for a visitor who asked for less motion", () => {
    setQuery(REDUCED, true);
    start();
    expect(one("uReveal")).toBe(1);
  });

  it("does not play again when the context comes back", () => {
    const { canvas } = start();
    flush(50, 40);
    expect(one("uReveal")).toBe(1);
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextrestored"));
    });
    flush();
    expect(one("uReveal")).toBe(1);
  });
});

describe("the pointer", () => {
  it("leans the cone toward a pointer in the box, and straight again when it leaves", () => {
    start();
    expect(one("uLean")).toBe(0);
    move(1000, 300);
    flush(50, 40);
    expect(one("uLean")).toBeCloseTo(MAX_LEAN, 3);
    move(0, 300);
    flush(50, 40);
    expect(one("uLean")).toBeCloseTo(-MAX_LEAN, 3);
    move(500, 300);
    flush(50, 40);
    expect(Math.abs(one("uLean"))).toBeLessThan(1e-3);
  });

  it("eases the lean in with a time constant of 0.2 s rather than jumping", () => {
    start();
    move(1000, 300);
    flush(50);
    const after50ms = one("uLean");
    expect(after50ms).toBeGreaterThan(0);
    expect(after50ms).toBeLessThan(MAX_LEAN * 0.5);
    expect(after50ms).toBeCloseTo(MAX_LEAN * (1 - Math.exp(-0.25)), 6);
  });

  it("does not lean toward a pointer outside the box", () => {
    rect = { left: 100, top: 100, width: 400, height: 200 };
    start();
    move(900, 150);
    flush(50, 20);
    expect(one("uLean")).toBe(0);
    expect(one("uShadow")).toBe(0);
  });

  it("measures the pointer from the box, not from the page", () => {
    rect = { left: 100, top: 100, width: 400, height: 200 };
    start();
    move(500, 200);
    flush(50, 40);
    expect(one("uLean")).toBeCloseTo(MAX_LEAN, 3);
    expect(uniform("uPointer")).toEqual([400, 100]);
  });

  it("brings a shadow in over 0.25 s and out over 0.5 s", () => {
    start();
    expect(one("uShadow")).toBe(0);
    move(500, 300);
    flush(50, 1);
    expect(one("uShadow")).toBeCloseTo(0.2, 5);
    flush(50, 4);
    expect(one("uShadow")).toBeCloseTo(1, 5);
    expect(uniform("uPointer")).toEqual([500, 300]);
    pointer("pointerout", 0, 0, { relatedTarget: null });
    flush(50, 5);
    expect(one("uShadow")).toBeCloseTo(0.5, 5);
    flush(50, 5);
    expect(one("uShadow")).toBeCloseTo(0, 5);
  });

  it("keeps the shadow while the pointer moves to another element of the page", () => {
    start();
    move(500, 300);
    flush(50, 6);
    pointer("pointerout", 0, 0, { relatedTarget: document.body });
    flush(50, 3);
    expect(one("uShadow")).toBeCloseTo(1, 5);
  });

  it("lets go of a finger that lifts off the screen but not of a mouse button", () => {
    start();
    move(500, 300);
    flush(50, 6);
    pointer("pointerup", 500, 300, { pointerType: "mouse" });
    flush(50, 3);
    expect(one("uShadow")).toBeCloseTo(1, 5);
    pointer("pointerup", 500, 300, { pointerType: "touch" });
    flush(50, 12);
    expect(one("uShadow")).toBeCloseTo(0, 5);
  });

  it("follows the box when the page scrolls under a still pointer", () => {
    start();
    move(500, 300);
    flush(50, 6);
    expect(one("uShadow")).toBeCloseTo(1, 5);
    rect = { ...rect, top: -1000 };
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    flush(50, 12);
    expect(one("uShadow")).toBeCloseTo(0, 5);
  });

  it("ignores a scroll before the pointer has been seen", () => {
    start();
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    flush(50, 3);
    expect(one("uShadow")).toBe(0);
  });
});

describe("ripples", () => {
  it("has none at first", () => {
    start();
    expect(ripples()).toEqual([-1, -1, -1, -1]);
  });

  it("starts one on a click inside the box and sends it out over 2 s", () => {
    start();
    press(500, 300);
    flush(50);
    expect(ripples()[0]).toBeCloseTo(0.025, 5);
    expect(ripples().slice(1)).toEqual([-1, -1, -1]);
    flush(50, 19);
    expect(ripples()[0]).toBeCloseTo(0.5, 5);
    flush(50, 19);
    expect(ripples()[0]).toBeCloseTo(0.975, 5);
    flush(50, 2);
    expect(ripples()).toEqual([-1, -1, -1, -1]);
    expect(RIPPLE_SECONDS).toBe(2);
  });

  it("runs four at once and replaces the oldest", () => {
    start();
    for (let i = 0; i < MAX_RIPPLES; i++) {
      press(500, 300);
      flush(50);
    }
    const four = ripples();
    expect(four.every((progress) => progress >= 0)).toBe(true);
    expect(four).toEqual(four.toSorted((a, b) => b - a));
    press(500, 300);
    flush(50);
    const replaced = ripples();
    expect(replaced).toHaveLength(MAX_RIPPLES);
    expect(replaced.every((progress) => progress >= 0)).toBe(true);
    expect(replaced[0]).toBeCloseTo((four[1] ?? 0) + 0.025, 5);
    expect(replaced[3]).toBeCloseTo(0.025, 5);
  });

  it("starts none for a click outside the box, a secondary button or a second finger", () => {
    rect = { left: 100, top: 100, width: 400, height: 200 };
    start();
    press(50, 50);
    press(300, 200, { button: 2 });
    press(300, 200, { isPrimary: false });
    flush(50, 3);
    expect(ripples()).toEqual([-1, -1, -1, -1]);
  });

  it("starts none for a visitor who asked for less motion", () => {
    setQuery(REDUCED, true);
    start();
    press(500, 300);
    flush(50, 3);
    expect(ripples()).toEqual([-1, -1, -1, -1]);
  });

  it("measures the click from the box", () => {
    rect = { left: 100, top: 100, width: 400, height: 200 };
    start();
    press(600, 150);
    flush(50);
    expect(ripples()[0]).toBe(-1);
    press(300, 200);
    flush(50);
    expect(ripples()[0]).toBeGreaterThan(0);
  });
});

describe("reduced motion", () => {
  beforeEach(() => setQuery(REDUCED, true));

  it("plays no intro, shadow or ripples, but the light keeps drifting", () => {
    start();
    move(500, 300);
    press(500, 300);
    const first = one("uTime");
    flush(50, 10);
    expect(one("uReveal")).toBe(1);
    expect(one("uShadow")).toBe(0);
    expect(uniform("uRipples")).toEqual([-1, -1, -1, -1]);
    expect(one("uTime")).toBeGreaterThan(first);
  });

  it("is read once, when the light mounts", () => {
    start();
    changeQuery(REDUCED, false);
    move(500, 300);
    flush(50, 10);
    expect(one("uShadow")).toBe(0);
    expect(queries.get(REDUCED)?.listeners.size).toBe(0);
  });

  it("is not asked about again by a light that mounted without it", () => {
    setQuery(REDUCED, false);
    start();
    changeQuery(REDUCED, true);
    move(500, 300);
    flush(50, 10);
    expect(one("uShadow")).toBe(1);
  });
});

describe("pausing", () => {
  it("stops drawing while the box is off screen and starts again when it returns", () => {
    start();
    flush(16, 3);
    intersect(false);
    expect(queue.size).toBe(0);
    const drawn = gl.count("draw");
    flush(16, 5);
    expect(gl.count("draw")).toBe(drawn);
    intersect(true);
    expect(queue.size).toBe(1);
    flush();
    expect(gl.count("draw")).toBe(drawn + 1);
  });

  it("stops drawing while the tab is hidden and starts again when it is shown", () => {
    start();
    hidden = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(queue.size).toBe(0);
    hidden = false;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(queue.size).toBe(1);
  });

  it("resumes without a jump in time, however long it was away", () => {
    start();
    flush(16, 10);
    const before = one("uTime");
    intersect(false);
    clock += 3_600_000;
    intersect(true);
    flush();
    expect(one("uTime") - before).toBeCloseTo(FIRST_STEP, 6);
    flush(16);
    expect(one("uTime") - before).toBeCloseTo(FIRST_STEP + 0.016, 6);
  });

  it("keeps the intro where it was while away", () => {
    start();
    flush(50, 10);
    const reveal = one("uReveal");
    intersect(false);
    clock += 60_000;
    intersect(true);
    flush();
    expect(one("uReveal")).toBeGreaterThanOrEqual(reveal);
    expect(one("uReveal")).toBeLessThan(1);
  });

  it("stays paused while one of the two reasons remains", () => {
    start();
    intersect(false);
    hidden = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    hidden = false;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(queue.size).toBe(0);
    intersect(true);
    expect(queue.size).toBe(1);
  });

  it("does not queue a second frame when woken while one is waiting", () => {
    start();
    intersect(true);
    intersect(true);
    expect(queue.size).toBe(1);
  });

  it("ignores an observer report with no entries", () => {
    start();
    for (const observer of intersections) act(() => observer.callback([], observer));
    expect(queue.size).toBe(1);
  });
});

// The browser reports attribute changes to a MutationObserver a moment later.
const settle = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 5));
  });

describe("the page's scheme", () => {
  it("follows the inline color-scheme of the html element", async () => {
    start({ color: "#ff0000", lightColor: "#0000ff" });
    expect(one("uDark")).toBe(0);
    expect(uniform("uInk")).toEqual([0, 0, 1]);
    document.documentElement.style.colorScheme = "dark";
    await settle();
    flush();
    expect(one("uDark")).toBe(1);
    expect(uniform("uInk")).toEqual([1, 0, 0]);
    document.documentElement.style.colorScheme = "light";
    await settle();
    flush();
    expect(one("uDark")).toBe(0);
  });

  it("follows data-theme when there is no inline scheme", async () => {
    start();
    document.documentElement.setAttribute("data-theme", "dark");
    await settle();
    flush();
    expect(one("uDark")).toBe(1);
    document.documentElement.setAttribute("data-theme", "light");
    await settle();
    flush();
    expect(one("uDark")).toBe(0);
  });

  it("prefers the inline scheme to data-theme, and data-theme to the media query", async () => {
    setQuery(DARK, true);
    document.documentElement.setAttribute("data-theme", "light");
    start();
    expect(one("uDark")).toBe(0);
    document.documentElement.style.colorScheme = "dark";
    await settle();
    flush();
    expect(one("uDark")).toBe(1);
    document.documentElement.style.colorScheme = "light";
    document.documentElement.setAttribute("data-theme", "dark");
    await settle();
    flush();
    expect(one("uDark")).toBe(0);
  });

  it("follows the media query when nothing else says", () => {
    start();
    expect(one("uDark")).toBe(0);
    changeQuery(DARK, true);
    flush();
    expect(one("uDark")).toBe(1);
    changeQuery(DARK, false);
    flush();
    expect(one("uDark")).toBe(0);
  });

  it("redraws at once on a change, even while paused", async () => {
    start();
    intersect(false);
    const drawn = gl.count("draw");
    document.documentElement.style.colorScheme = "dark";
    await settle();
    expect(gl.count("draw")).toBe(drawn + 1);
    expect(one("uDark")).toBe(1);
    expect(queue.size).toBe(0);
  });

  it("leaves the frame loop alone when it is running", async () => {
    start();
    const drawn = gl.count("draw");
    document.documentElement.style.colorScheme = "dark";
    await settle();
    expect(gl.count("draw")).toBe(drawn);
    expect(queue.size).toBe(1);
  });

  it("is not moved by other attributes of the html element", async () => {
    start();
    intersect(false);
    const drawn = gl.count("draw");
    document.documentElement.setAttribute("lang", "zh");
    await settle();
    expect(gl.count("draw")).toBe(drawn);
  });
});

describe("the buffer", () => {
  it("follows the box when it is resized", () => {
    const { canvas } = start();
    resizeTo(500, 250);
    expect(canvas?.width).toBe(500);
    expect(canvas?.height).toBe(250);
    expect(gl.viewports.at(-1)).toEqual([0, 0, 500, 250]);
    flush();
    expect(uniform("uRes")).toEqual([500, 250]);
    expect(uniform("uSource")).toEqual([250, -50]);
  });

  // formal/site HeroLight, finding 4: a new size clears the buffer, and the browser paints right
  // after the resize callbacks, before the loop's next tick.
  it("draws a new size at once while the loop runs, so no frame is painted blank", () => {
    start();
    const drawn = gl.count("draw");
    resizeTo(500, 250);
    expect(gl.count("draw")).toBe(drawn + 1);
    expect(uniform("uRes")).toEqual([500, 250]);
    flush();
    expect(gl.count("draw")).toBe(drawn + 2);
  });

  it("scales by the device pixel ratio, up to 2", () => {
    vi.stubGlobal("devicePixelRatio", 3);
    const { canvas } = start();
    expect(canvas?.width).toBe(2000);
    expect(canvas?.height).toBe(1200);
  });

  it("holds the buffer to 2.4 million pixels", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    rect = { left: 0, top: 0, width: 1920, height: 1080 };
    const { canvas } = start();
    const pixels = (canvas?.width ?? 0) * (canvas?.height ?? 0);
    expect(pixels).toBeLessThanOrEqual(MAX_PIXELS);
    expect(pixels).toBeGreaterThan(MAX_PIXELS * 0.99);
    expect((canvas?.width ?? 0) / (canvas?.height ?? 1)).toBeCloseTo(1920 / 1080, 2);
    resizeTo(3000, 2000);
    expect((canvas?.width ?? 0) * (canvas?.height ?? 0)).toBeLessThanOrEqual(MAX_PIXELS);
  });

  it("measures the box again when the window is resized, as when the ratio changes", () => {
    const { canvas } = start();
    vi.stubGlobal("devicePixelRatio", 2);
    rect = { ...rect, width: 800, height: 400 };
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(canvas?.width).toBe(1600);
    expect(canvas?.height).toBe(800);
  });

  it("ignores a report with no entries", () => {
    const { canvas } = start();
    for (const observer of resizers) act(() => observer.callback([], observer));
    expect(canvas?.width).toBe(1000);
  });

  it("keeps the buffer when the size has not changed", () => {
    const { canvas } = start();
    resizeTo(1000, 600);
    expect(canvas?.width).toBe(1000);
    expect(canvas?.height).toBe(600);
    expect(gl.viewports.at(-1)).toEqual([0, 0, 1000, 600]);
  });
});

describe("the props", () => {
  it("are read by the next frame without rebuilding anything", () => {
    const { rerender } = start({ reach: 1, strength: 1 });
    const programs = gl.count("createProgram");
    rerender(<HeroLight reach={3} strength={2} color="#00ff00" lightColor="#ff00ff" />);
    flush();
    expect(one("uReach")).toBe(3);
    expect(one("uStrength")).toBe(2);
    expect(uniform("uInk")).toEqual([1, 0, 1]);
    expect(gl.count("createProgram")).toBe(programs);
  });
});

describe("a lost context", () => {
  it("cancels the event, stops drawing and draws nothing until it is restored", () => {
    const { canvas } = start();
    const event = new Event("webglcontextlost", { cancelable: true });
    act(() => {
      canvas?.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(queue.size).toBe(0);
    const drawn = gl.count("draw");
    resizeTo(400, 300);
    intersect(true);
    flush(16, 3);
    expect(gl.count("draw")).toBe(drawn);
    expect(queue.size).toBe(0);
  });

  it("rebuilds the program and the buffers when it comes back, and draws again", () => {
    const { canvas } = start();
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    expect(gl.count("createProgram")).toBe(1);
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextrestored"));
    });
    expect(gl.count("createProgram")).toBe(2);
    expect(gl.count("createBuffer")).toBe(2);
    expect(gl.count("createVertexArray")).toBe(2);
    expect(gl.viewports.at(-1)).toEqual([0, 0, 1000, 600]);
    const drawn = gl.count("draw");
    flush();
    expect(gl.count("draw")).toBe(drawn + 1);
    expect(queue.size).toBe(1);
  });

  it("stays idle when the rebuild fails", () => {
    const { canvas } = start();
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    gl.compiles = false;
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextrestored"));
    });
    expect(queue.size).toBe(0);
    const drawn = gl.count("draw");
    flush(16, 3);
    expect(gl.count("draw")).toBe(drawn);
  });

  it("does not delete resources it no longer owns when unmounted while lost", () => {
    const { canvas, unmount } = start();
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    unmount();
    expect(gl.count("deleteProgram")).toBe(0);
    expect(gl.extension?.loseContext).toHaveBeenCalledTimes(1);
  });

  it("restores a size set while it was lost", () => {
    const { canvas } = start();
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    resizeTo(640, 480);
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextrestored"));
    });
    expect(gl.viewports.at(-1)).toEqual([0, 0, 640, 480]);
    flush();
    expect(uniform("uRes")).toEqual([640, 480]);
  });

  it("skips the viewport on a restore when the box has no size", () => {
    rect = { left: 0, top: 0, width: 0, height: 0 };
    const { canvas } = start();
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    });
    const viewports = gl.viewports.length;
    act(() => {
      canvas?.dispatchEvent(new Event("webglcontextrestored"));
    });
    expect(gl.viewports).toHaveLength(viewports);
  });
});

describe("unmounting", () => {
  it("cancels the frame, drops the observers and releases the context", () => {
    const { unmount, box } = start();
    expect(queue.size).toBe(1);
    unmount();
    expect(queue.size).toBe(0);
    expect(intersections.every((observer) => observer.disconnected)).toBe(true);
    expect(resizers.every((observer) => observer.disconnected)).toBe(true);
    expect(intersections.length).toBeGreaterThan(0);
    expect(resizers.length).toBeGreaterThan(0);
    expect(gl.count("deleteProgram")).toBe(1);
    expect(gl.count("deleteBuffer")).toBe(1);
    expect(gl.count("deleteVertexArray")).toBe(1);
    expect(gl.extension?.loseContext).toHaveBeenCalledTimes(1);
    expect(box.querySelector("canvas")).toBeNull();
  });

  it("removes every listener it added, with the same handler", () => {
    const ours = [
      "pointermove",
      "pointerdown",
      "pointerup",
      "pointercancel",
      "pointerout",
      "scroll",
      "resize",
      "visibilitychange",
    ];
    const targets = [window, document] as const;
    const spies = targets.map((target) => ({
      added: vi.spyOn(target, "addEventListener"),
      removed: vi.spyOn(target, "removeEventListener"),
    }));
    const { unmount } = start();
    unmount();
    const addedTypes = new Set<string>();
    for (const { added, removed } of spies) {
      for (const [type, handler] of added.mock.calls) {
        if (!ours.includes(type)) continue;
        addedTypes.add(type);
        expect(removed.mock.calls.some(([t, h]) => t === type && h === handler)).toBe(true);
      }
    }
    expect([...addedTypes].toSorted()).toEqual([...ours].toSorted());
    expect(queries.get(DARK)?.listeners.size).toBe(0);
  });

  it("stops reacting to the window and the page", async () => {
    const { unmount } = start();
    unmount();
    move(500, 300);
    press(500, 300);
    document.documentElement.style.colorScheme = "dark";
    await act(async () => {});
    hidden = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(queue.size).toBe(0);
    expect(gl.count("draw")).toBe(1);
  });

  it("is safe to unmount before the first frame and with no extension", () => {
    gl.extension = null;
    const { unmount } = mount();
    expect(() => unmount()).not.toThrow();
    expect(queue.size).toBe(0);
  });

  it("can mount again after it was unmounted, as React does in development", () => {
    const first = mount();
    first.unmount();
    const second = start();
    expect(second.box.querySelector("canvas")).not.toBeNull();
    expect(gl.count("draw")).toBe(1);
  });
});
