import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef } from "react";
import {
  DEFAULT_COLOR,
  FRAGMENT_SHADER,
  VERTEX_SHADER,
  aimTarget,
  bufferSize,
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
  type Rgb,
  type Scene,
  type Scheme,
} from "./heroLight";

const styles = stylex.create({
  box: {
    position: "relative",
    width: "100%",
    height: "100%",
    overflow: "hidden",
    pointerEvents: "none",
  },
  canvas: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    display: "block",
    pointerEvents: "none",
  },
});

export type HeroLightProps = {
  /** The light on a dark page. */
  color?: string;
  /** The silver ink on a light page. Defaults to `color`. */
  lightColor?: string;
  /** How far the shafts reach, in screen heights. */
  reach?: number;
  /** How bright the light is. */
  strength?: number;
};

type Config = Required<Omit<HeroLightProps, "lightColor">> & { lightColor: string };

type UniformName =
  | "uRes"
  | "uSource"
  | "uPointer"
  | "uInk"
  | "uDark"
  | "uTime"
  | "uReach"
  | "uStrength"
  | "uReveal"
  | "uLean"
  | "uShadow"
  | "uRipples";

type Resources = {
  readonly program: WebGLProgram;
  readonly buffer: WebGLBuffer;
  readonly vertexArray: WebGLVertexArrayObject | null;
  readonly uniforms: Readonly<Record<UniformName, WebGLUniformLocation | null>>;
};

const compile = (gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
};

/** The program, the buffer of one oversized triangle and the uniform locations; null on failure. */
const build = (gl: WebGL2RenderingContext): Resources | null => {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const release = () => {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
  };
  if (!vertex || !fragment || !program || !buffer) {
    release();
    if (program) gl.deleteProgram(program);
    if (buffer) gl.deleteBuffer(buffer);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  release();
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
    return null;
  }
  const vertexArray = gl.createVertexArray();
  gl.bindVertexArray(vertexArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "aCorner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  // Premultiplied alpha: the light blends over the page as it is.
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const at = (name: UniformName) => gl.getUniformLocation(program, name);
  const uniforms = {
    uRes: at("uRes"),
    uSource: at("uSource"),
    uPointer: at("uPointer"),
    uInk: at("uInk"),
    uDark: at("uDark"),
    uTime: at("uTime"),
    uReach: at("uReach"),
    uStrength: at("uStrength"),
    uReveal: at("uReveal"),
    uLean: at("uLean"),
    uShadow: at("uShadow"),
    uRipples: at("uRipples"),
  } satisfies Record<UniformName, WebGLUniformLocation | null>;
  return { program, buffer, vertexArray, uniforms };
};

const media = (query: string): MediaQueryList | null =>
  typeof window.matchMedia === "function" ? window.matchMedia(query) : null;

const dispose = (gl: WebGL2RenderingContext, resources: Resources) => {
  gl.deleteProgram(resources.program);
  gl.deleteBuffer(resources.buffer);
  if (resources.vertexArray) gl.deleteVertexArray(resources.vertexArray);
};

/**
 * Draws the light into a new canvas in `box` and keeps it moving. Returns the function that takes
 * everything away again, or null when there is no WebGL2 (the box is then left empty).
 */
export const attachHeroLight = (box: HTMLElement, getConfig: () => Config): (() => void) | null => {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const sx = stylex.props(styles.canvas);
  canvas.className = sx.className ?? "";
  Object.assign(canvas.style, sx.style);

  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  let resources = build(gl);
  if (!resources) {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return null;
  }
  box.appendChild(canvas);

  const motion = media("(prefers-reduced-motion: reduce)");
  // Read once: a visitor who asked for less motion gets no intro, shadow or ripples.
  const reduced = motion?.matches ?? false;
  const dark = media("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  const readScheme = (): Scheme =>
    resolveScheme(root.style.colorScheme, root.getAttribute("data-theme"), dark?.matches ?? false);

  let scheme = readScheme();
  let scene: Scene = initialScene(reduced);
  let pointer: Pointer | null = null;
  let width = 0;
  let height = 0;
  let onScreen = true;
  let lost = false;
  let frameId = 0;
  let lastMs: number | null = null;
  let hasDrawn = false;

  const draw = () => {
    if (!resources || lost || width === 0) return;
    const { uniforms } = resources;
    const config = getConfig();
    const ink: Rgb = parseColor(scheme === "dark" ? config.color : config.lightColor);
    const source = sourcePosition(width, height);
    const target = pointer?.inside ? pointer : { x: 0.5, y: 0.5 };
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uniforms.uRes, width, height);
    gl.uniform2f(uniforms.uSource, source.x, source.y);
    gl.uniform2f(uniforms.uPointer, target.x * width, target.y * height);
    gl.uniform3f(uniforms.uInk, ink[0], ink[1], ink[2]);
    gl.uniform1f(uniforms.uDark, scheme === "dark" ? 1 : 0);
    gl.uniform1f(uniforms.uTime, scene.drift);
    gl.uniform1f(uniforms.uReach, config.reach);
    gl.uniform1f(uniforms.uStrength, config.strength);
    gl.uniform1f(uniforms.uReveal, introReveal(scene.intro));
    gl.uniform1f(uniforms.uLean, scene.aim);
    gl.uniform1f(uniforms.uShadow, scene.shadow);
    gl.uniform1fv(uniforms.uRipples, new Float32Array(rippleProgress(scene)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    hasDrawn = true;
  };

  const canRun = () => onScreen && !document.hidden && !lost && resources !== null;

  const tick = (now: number) => {
    frameId = 0;
    const dt = frameDelta(lastMs, now);
    lastMs = now;
    scene = stepScene(
      scene,
      { dt, aimTarget: aimTarget(pointer), shadowWanted: pointer?.inside ?? false },
      reduced,
    );
    draw();
    if (canRun()) frameId = window.requestAnimationFrame(tick);
  };

  const wake = () => {
    if (frameId !== 0 || !canRun()) return;
    // The first frame after a pause has no earlier one to measure from.
    lastMs = null;
    frameId = window.requestAnimationFrame(tick);
  };
  const sleep = () => {
    window.cancelAnimationFrame(frameId);
    frameId = 0;
    lastMs = null;
  };

  const resize = (cssWidth: number, cssHeight: number) => {
    const size = bufferSize(cssWidth, cssHeight, window.devicePixelRatio);
    width = size.width;
    height = size.height;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (width > 0) gl.viewport(0, 0, width, height);
    // Setting a canvas's size clears its buffer. A new size is seen after the frame's animation
    // callbacks and before its paint, so waiting for the loop's next tick would paint the cleared
    // buffer for one frame: once a picture has been drawn, the new size is drawn at once, loop or
    // not. Before that the loop's first frame is the first picture.
    if (frameId === 0 || hasDrawn) draw();
  };
  const measure = () => {
    const rect = box.getBoundingClientRect();
    resize(rect.width, rect.height);
  };

  const onResizeObserved = (entries: ResizeObserverEntry[]) => {
    const last = entries[entries.length - 1];
    if (last) resize(last.contentRect.width, last.contentRect.height);
  };
  const resizeObserver =
    typeof ResizeObserver === "function" ? new ResizeObserver(onResizeObserved) : null;
  resizeObserver?.observe(box);

  const intersectionObserver =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          const last = entries[entries.length - 1];
          if (!last) return;
          onScreen = last.isIntersecting;
          if (onScreen) wake();
          else sleep();
        })
      : null;
  intersectionObserver?.observe(box);

  const onVisibility = () => {
    if (document.hidden) sleep();
    else wake();
  };

  const onSchemeChange = () => {
    scheme = readScheme();
    if (frameId === 0) draw();
  };
  const schemeObserver =
    typeof MutationObserver === "function" ? new MutationObserver(onSchemeChange) : null;
  schemeObserver?.observe(root, { attributes: true, attributeFilter: ["style", "data-theme"] });
  dark?.addEventListener("change", onSchemeChange);

  // Where the pointer last was in the viewport: the box moves under it when the page scrolls.
  let client: { readonly x: number; readonly y: number } | null = null;
  const place = (x: number, y: number): Pointer => locatePointer(x, y, box.getBoundingClientRect());
  const onMove = (event: PointerEvent) => {
    client = { x: event.clientX, y: event.clientY };
    pointer = place(client.x, client.y);
  };
  const onScroll = () => {
    if (client) pointer = place(client.x, client.y);
  };
  const onDown = (event: PointerEvent) => {
    client = { x: event.clientX, y: event.clientY };
    pointer = place(client.x, client.y);
    if (pointer.inside && event.isPrimary && event.button === 0)
      scene = startRipple(scene, reduced);
  };
  const onUp = (event: PointerEvent) => {
    // A finger lifted off the screen is no longer hovering anywhere.
    if (event.pointerType === "touch") {
      client = null;
      pointer = null;
    }
  };
  const onOut = (event: PointerEvent) => {
    if (event.relatedTarget === null) {
      client = null;
      pointer = null;
    }
  };

  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    resources = null;
    sleep();
  };
  const onRestored = () => {
    resources = build(gl);
    lost = resources === null;
    if (resources) {
      if (width > 0) gl.viewport(0, 0, width, height);
      wake();
    }
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });
  window.addEventListener("pointerup", onUp, { passive: true });
  window.addEventListener("pointercancel", onUp, { passive: true });
  window.addEventListener("pointerout", onOut, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", measure, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);

  // The loop is started first, so that the first picture is the loop's and not a separate one.
  wake();
  measure();

  return () => {
    sleep();
    resizeObserver?.disconnect();
    intersectionObserver?.disconnect();
    schemeObserver?.disconnect();
    dark?.removeEventListener("change", onSchemeChange);
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    window.removeEventListener("pointerout", onOut);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", measure);
    document.removeEventListener("visibilitychange", onVisibility);
    if (resources) dispose(gl, resources);
    resources = null;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
  };
};

/**
 * Volumetric light shafts that fan out from a source above the top edge: soft, irregular and
 * always drifting, with a glow at the source. They lean toward the pointer, cast a shadow behind
 * it and ripple outward where the box is clicked. It fills its parent and takes no pointer events.
 */
export const HeroLight = ({
  color = DEFAULT_COLOR,
  lightColor = color,
  reach = 1.6,
  strength = 1.5,
}: HeroLightProps) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const config = useRef<Config>({ color, lightColor, reach, strength });

  // The frame loop reads the latest props from the ref, so changing one never rebuilds the context.
  useEffect(() => {
    config.current = { color, lightColor, reach, strength };
  }, [color, lightColor, reach, strength]);

  useEffect(() => {
    const box = boxRef.current;
    /* istanbul ignore next -- the ref is always set once the effect runs; this only narrows the type */
    if (!box) return undefined;
    return attachHeroLight(box, () => config.current) ?? undefined;
  }, []);

  return <div ref={boxRef} {...stylex.props(styles.box)} data-hero-light="" />;
};
