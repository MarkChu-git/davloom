import { colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  DEFAULTS,
  FRAGMENT_SHADER,
  NO_POINTER,
  STATIC_TIME,
  UNIFORM_NAMES,
  VERTEX_SHADER,
  advanceTime,
  canvasSize,
  defaultColor,
  fallbackBackground,
  fallbackMask,
  frameDue,
  parseColor,
  pointerTarget,
  rayUniforms,
  resolveScheme,
  smoothPointer,
  tintFor,
  type CanvasSize,
  type Pointer,
  type RayOrigin,
  type RayParams,
  type Rgb,
  type Scheme,
  type Uniforms,
} from "./rays";

const styles = stylex.create({
  layer: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    display: "block",
    pointerEvents: "none",
    // Theme-aware (light-dark): near white in the dark scheme, near black in the light one.
    color: colorVars["--color-text-accent"],
  },
  fan: (image: string, mask: string) => ({
    backgroundImage: image,
    maskImage: mask,
    WebkitMaskImage: mask,
  }),
});

// ---------------------------------------------------------------------------------------------
// The thin layer over WebGL. It takes only the calls it makes, so a test can hand it a fake.

export type RaysGL = Pick<
  WebGLRenderingContext,
  | "ARRAY_BUFFER"
  | "COMPILE_STATUS"
  | "FLOAT"
  | "FRAGMENT_SHADER"
  | "LINK_STATUS"
  | "STATIC_DRAW"
  | "TRIANGLES"
  | "VERTEX_SHADER"
  | "attachShader"
  | "bindBuffer"
  | "bufferData"
  | "compileShader"
  | "createBuffer"
  | "createProgram"
  | "createShader"
  | "deleteBuffer"
  | "deleteProgram"
  | "deleteShader"
  | "drawArrays"
  | "enableVertexAttribArray"
  | "getAttribLocation"
  | "getProgramParameter"
  | "getShaderParameter"
  | "getUniformLocation"
  | "linkProgram"
  | "shaderSource"
  | "uniform1f"
  | "uniform2f"
  | "uniform3f"
  | "useProgram"
  | "vertexAttribPointer"
  | "viewport"
>;

export interface RaysRenderer {
  draw(uniforms: Uniforms, size: CanvasSize): void;
  dispose(): void;
}

/** One oversized triangle that covers the whole clip space. */
const TRIANGLE = new Float32Array([-1, -1, 3, -1, -1, 3]);

const compile = (gl: RaysGL, type: number, source: string): WebGLShader | null => {
  const shader = gl.createShader(type);
  if (shader === null) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true) return shader;
  gl.deleteShader(shader);
  return null;
};

/** Builds the program and the triangle, or answers null (and leaves nothing behind) if it cannot. */
export const createRaysRenderer = (gl: RaysGL): RaysRenderer | null => {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  const release = () => {
    if (vertex !== null) gl.deleteShader(vertex);
    if (fragment !== null) gl.deleteShader(fragment);
    if (program !== null) gl.deleteProgram(program);
    if (buffer !== null) gl.deleteBuffer(buffer);
  };
  if (vertex === null || fragment === null || program === null || buffer === null) {
    release();
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    release();
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, TRIANGLE, gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const locations = UNIFORM_NAMES.map((name) => ({
    name,
    location: gl.getUniformLocation(program, name),
  }));
  return {
    draw: (uniforms, size) => {
      gl.viewport(0, 0, size.width, size.height);
      for (const { name, location } of locations) {
        const [x = 0, y = 0, z = 0] = uniforms[name];
        if (name === "u_source" || name === "u_axis") gl.uniform2f(location, x, y);
        else if (name === "u_color") gl.uniform3f(location, x, y, z);
        else gl.uniform1f(location, x);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: release,
  };
};

// ---------------------------------------------------------------------------------------------
// The component

export interface LightRaysProps {
  /** Where the rays shine from. */
  origin?: RayOrigin;
  /** How far they reach, in box heights: 1 is nearly gone at the far edge. */
  rayLength?: number;
  /** 0.8 gives rays about 40% opaque near the source. */
  intensity?: number;
  /** 1 is one shimmer cycle every 6 to 8 seconds. */
  speed?: number;
  /** 0 to 1, a slow variation of the overall intensity. */
  flicker?: number;
  /** A CSS color; without it the rays take the theme's. */
  raysColor?: string;
  /** Whether the beam leans toward the pointer. */
  followPointer?: boolean;
  className?: string;
  xstyle?: stylex.StyleXStyles;
}

const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  premultipliedAlpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  powerPreference: "low-power",
};

/**
 * Soft volumetric rays shining from one point on the edge of the nearest positioned parent. It is
 * decoration: hidden from assistive technology, deaf to the pointer, and it never changes layout.
 * Without WebGL it shows a still fan made of CSS gradients.
 */
export const LightRays = ({
  origin = DEFAULTS.origin,
  rayLength = DEFAULTS.rayLength,
  intensity = DEFAULTS.intensity,
  speed = DEFAULTS.speed,
  flicker = DEFAULTS.flicker,
  raysColor,
  followPointer = true,
  className,
  xstyle,
}: LightRaysProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  const params = useRef<{ shape: RayParams; follow: boolean; tinted: boolean }>({
    shape: { origin, rayLength, intensity, speed, flicker },
    follow: followPointer,
    tinted: raysColor === undefined,
  });
  const refresh = useRef<(() => void) | null>(null);

  useEffect(() => {
    params.current = {
      shape: { origin, rayLength, intensity, speed, flicker },
      follow: followPointer,
      tinted: raysColor === undefined,
    };
    refresh.current?.();
  }, [origin, rayLength, intensity, speed, flicker, followPointer, raysColor]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (fallback || canvas === null) return undefined;
    const gl = canvas.getContext("webgl", CONTEXT_ATTRIBUTES);
    let renderer = gl === null ? null : createRaysRenderer(gl);
    if (gl === null || renderer === null) {
      setFallback(true);
      return undefined;
    }

    const root = document.documentElement;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    let reduced = motion.matches;
    let onScreen = false;
    let lost = false;
    let frameId = 0;
    let lastFrame: number | null = null;
    let time = STATIC_TIME;
    let pointer: Pointer = NO_POINTER;
    let client: { x: number; y: number } | null = null;
    let size = canvasSize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
    let scheme: Scheme = "dark";
    let color: Rgb = defaultColor(scheme);

    const readColor = () => {
      scheme = resolveScheme(root.style.colorScheme, root.getAttribute("data-theme"), dark.matches);
      const theme = parseColor(getComputedStyle(canvas).color) ?? defaultColor(scheme);
      color = params.current.tinted ? tintFor(theme, scheme) : theme;
    };

    const render = (dtMs: number) => {
      if (lost || renderer === null) return;
      const { shape, follow } = params.current;
      if (reduced) {
        pointer = NO_POINTER;
        time = STATIC_TIME;
      } else {
        const target =
          follow && client !== null
            ? pointerTarget(client.x, client.y, canvas.getBoundingClientRect())
            : NO_POINTER;
        pointer = smoothPointer(pointer, target, dtMs);
        time = advanceTime(time, dtMs, shape.speed);
      }
      renderer.draw(rayUniforms(shape, size, pointer, time, color, scheme), size);
    };

    const frame = (now: number) => {
      frameId = requestAnimationFrame(frame);
      if (lastFrame !== null && !frameDue(now, lastFrame)) return;
      const dt = lastFrame === null ? 0 : now - lastFrame;
      lastFrame = now;
      render(dt);
    };

    /** Runs the loop only while there is something to see and it moves. */
    const sync = () => {
      const run = onScreen && document.visibilityState !== "hidden" && !reduced && !lost;
      if (run && frameId === 0) {
        lastFrame = null;
        frameId = requestAnimationFrame(frame);
      } else if (!run && frameId !== 0) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
    };

    /** With no loop to redraw it, a change in what is drawn must draw once itself. */
    const redraw = () => {
      if (frameId === 0) render(0);
    };

    const resize = () => {
      size = canvasSize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
      canvas.width = size.width;
      canvas.height = size.height;
      // Resizing clears the canvas; draw at once rather than leave it empty until the next frame.
      render(0);
    };

    const onRefresh = () => {
      readColor();
      redraw();
    };

    const onMotion = () => {
      reduced = motion.matches;
      sync();
      redraw();
    };

    const onLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      renderer = null;
      sync();
    };

    const onRestored = () => {
      renderer = createRaysRenderer(gl);
      if (renderer === null) {
        setFallback(true);
        return;
      }
      lost = false;
      sync();
      render(0);
    };

    const onPointer = (event: PointerEvent) => {
      client = { x: event.clientX, y: event.clientY };
    };

    readColor();
    refresh.current = onRefresh;
    const sizes = new ResizeObserver(resize);
    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      sync();
      redraw();
    });
    const theme = new MutationObserver(onRefresh);
    sizes.observe(canvas);
    visibility.observe(canvas);
    theme.observe(root, { attributes: true, attributeFilter: ["style", "class", "data-theme"] });
    dark.addEventListener("change", onRefresh);
    motion.addEventListener("change", onMotion);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pointermove", onPointer, { passive: true });
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    canvas.width = size.width;
    canvas.height = size.height;
    render(0);

    return () => {
      refresh.current = null;
      if (frameId !== 0) cancelAnimationFrame(frameId);
      sizes.disconnect();
      visibility.disconnect();
      theme.disconnect();
      dark.removeEventListener("change", onRefresh);
      motion.removeEventListener("change", onMotion);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      renderer?.dispose();
    };
  }, [fallback]);

  const fan = fallback
    ? stylex.props(
        styles.layer,
        styles.fan(fallbackBackground(origin), fallbackMask(origin, rayLength)),
        xstyle,
      )
    : stylex.props(styles.layer, xstyle);
  const style: CSSProperties =
    raysColor === undefined ? { ...fan.style } : { ...fan.style, color: raysColor };
  const merged = className === undefined ? fan.className : `${fan.className ?? ""} ${className}`;

  return fallback ? (
    <div aria-hidden="true" className={merged} style={style} />
  ) : (
    <canvas ref={canvasRef} aria-hidden="true" className={merged} style={style} />
  );
};
