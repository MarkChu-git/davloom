// Adapted from LightRays of React Bits (https://reactbits.dev/backgrounds/light-rays) by David Haz.
//
// Copyright (c) 2026 David Haz. MIT + Commons Clause License Condition v1.0: this file stays under
// that license, not under the AGPL-3.0 of the rest of the repository, and it is not for sale,
// sublicense or redistribution on its own, in a bundle or as a port. The license text is in
// THIRD_PARTY.md. What changed from the original: StyleX in place of the CSS file, the pure parts
// in rays.ts, a page that is light or dark deciding the ink (`lightMode="auto"`), and a color of
// its own for the light page (`lightColor`).
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import {
  FRAGMENT_SHADER,
  MAX_PULSES,
  PULSE_SECONDS,
  VERTEX_SHADER,
  aimDirection,
  bufferRatio,
  clamp,
  pulseData,
  resolveScheme,
  settingsOf,
  smoother,
  type LightRaysProps,
  type Scheme,
} from "./rays";

export type { LightRaysProps, RaysOrigin } from "./rays";

const styles = stylex.create({
  box: {
    position: "relative",
    width: "100%",
    height: "100%",
    overflow: "hidden",
    pointerEvents: "none",
  },
  canvas: { position: "absolute", inset: 0, display: "block", width: "100%", height: "100%" },
});

interface Program {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

const compile = (gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null => {
  const shader = gl.createShader(type);
  if (shader === null) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true) {
    console.error(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
};

/** Makes the program current. A function of its own, since a call named `use…` reads as a hook. */
const activate = (gl: WebGL2RenderingContext, program: WebGLProgram) => gl.useProgram(program);

const link = (gl: WebGL2RenderingContext): Program | null => {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = vertex !== null && fragment !== null ? gl.createProgram() : null;
  if (vertex === null || fragment === null || program === null) {
    if (vertex !== null) gl.deleteShader(vertex);
    if (fragment !== null) gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    console.error(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  const uniforms: Program["uniforms"] = {};
  const count = Number(gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS));
  for (let index = 0; index < count; index++) {
    const info = gl.getActiveUniform(program, index);
    if (info !== null) {
      uniforms[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(program, info.name);
    }
  }
  return { program, uniforms };
};

/**
 * Volumetric rays of light from one edge of the nearest positioned parent, with a glow at the
 * source and a haze drifting through them. The pointer steers the beam and casts a shadow, a click
 * sends a ripple through it. It is decoration: hidden from assistive technology and deaf to the
 * pointer. Where WebGL 2 is missing it draws nothing.
 */
export const LightRays = (props: LightRaysProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wakeRef = useRef<(() => void) | null>(null);
  const [generation, setGeneration] = useState(0);

  const settings = settingsOf(props);
  const settingsRef = useRef(settings);

  // The loop reads the latest props from the ref. A change redraws at once, also at rest. This
  // effect runs before the one that starts the loop, so the ref is current when the loop begins.
  useEffect(() => {
    settingsRef.current = settings;
    wakeRef.current?.();
  });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (container === null || canvas === null) return undefined;

    const gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    });
    const shader = gl === null ? null : link(gl);
    if (gl === null || shader === null) return undefined;

    const root = document.documentElement;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const reduced = motion.matches;
    const vao = gl.createVertexArray();
    const size = { width: 1, height: 1, ratio: 1 };
    const pointer = { x: 0.5, y: 0.5, inside: false, seen: false };
    const aim = { x: 0.5, y: 0.5 };
    const shade = { x: 0.5, y: 0.5, presence: 0 };
    const pulses: { age: number }[] = [];
    const pulses4 = new Float32Array(MAX_PULSES * 4);
    let time = 0;
    let opening = settingsRef.current.intro && !reduced && generation === 0 ? 0 : 1;
    let raf = 0;
    let last = 0;
    let visible = true;
    let pageVisible = document.visibilityState !== "hidden";
    let lost = false;
    let scheme: Scheme = resolveScheme(
      root.style.colorScheme,
      root.getAttribute("data-theme"),
      dark.matches,
    );

    let resizePending = false;
    const applyResize = () => {
      const s = settingsRef.current;
      const rect = container.getBoundingClientRect();
      const cssWidth = Math.max(1, rect.width);
      const cssHeight = Math.max(1, rect.height);
      const ratio = bufferRatio(s, cssWidth, cssHeight, window.devicePixelRatio);
      const width = Math.max(1, Math.round(cssWidth * ratio));
      const height = Math.max(1, Math.round(cssHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      size.width = cssWidth;
      size.height = cssHeight;
      size.ratio = width / cssWidth;
    };

    const frame = (now: number) => {
      raf = 0;
      if (resizePending) {
        resizePending = false;
        applyResize();
      }
      if (lost) return;
      const s = settingsRef.current;
      const light = s.lightMode === "auto" ? scheme === "light" : s.lightMode;
      const color = light ? s.lightColor : s.color;
      const dt = clamp((now - last) / 1000 || 0, 0, 0.05);
      last = Math.max(last, now);
      // A visitor who asked for less motion gets the light still: one picture, drawn once.
      if (!reduced) time += dt * s.speed;
      if (opening < 1) opening = Math.min(1, opening + dt / 1.8);

      const steer = 1 - Math.exp(-dt / 0.2);
      const aimX = s.follow && pointer.seen ? pointer.x : 0.5;
      const aimY = s.follow && pointer.seen ? pointer.y : 0.5;
      aim.x += (aimX - aim.x) * steer;
      aim.y += (aimY - aim.y) * steer;
      const glide = 1 - Math.exp(-dt / 0.08);
      shade.x += (pointer.x - shade.x) * glide;
      shade.y += (pointer.y - shade.y) * glide;
      const shading = pointer.inside && s.cursorShadow && !reduced;
      shade.presence +=
        ((shading ? 1 : 0) - shade.presence) * (1 - Math.exp(-dt / (shading ? 0.25 : 0.5)));

      for (let index = pulses.length - 1; index >= 0; index--) {
        const pulse = pulses[index];
        if (pulse === undefined) continue;
        pulse.age += dt;
        if (pulse.age >= PULSE_SECONDS) pulses.splice(index, 1);
      }

      const width = size.width;
      const height = size.height;
      const [dirX, dirY] = aimDirection(s, width, height, aim.x, aim.y);
      const eased = 1 - Math.pow(1 - opening, 3);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      activate(gl, shader.program);
      gl.bindVertexArray(vao);
      const u = shader.uniforms;
      gl.uniform2f(u.uResolution ?? null, canvas.width, canvas.height);
      gl.uniform1f(u.uScale ?? null, size.ratio);
      gl.uniform1f(u.uTime ?? null, time);
      gl.uniform2f(u.uSource ?? null, s.origin.anchor[0] * width, s.origin.anchor[1] * height);
      gl.uniform2f(u.uAim ?? null, dirX, dirY);
      gl.uniform1f(u.uReach ?? null, Math.max(width, height));
      gl.uniform3f(u.uColor ?? null, color[0] ?? 1, color[1] ?? 1, color[2] ?? 1);
      gl.uniform1f(u.uSpread ?? null, s.spread);
      gl.uniform1f(u.uLength ?? null, s.length);
      gl.uniform1f(u.uFade ?? null, s.fade);
      gl.uniform1f(u.uSaturation ?? null, s.saturation);
      gl.uniform1f(u.uPulsating ?? null, s.pulsating ? 1 : 0);
      gl.uniform1f(u.uNoise ?? null, s.noise);
      gl.uniform1f(u.uDistortion ?? null, s.distortion);
      gl.uniform1f(u.uDensity ?? null, s.density);
      gl.uniform1f(u.uSharpness ?? null, s.sharpness);
      gl.uniform1f(u.uGlow ?? null, s.glow);
      gl.uniform1f(u.uHaze ?? null, s.haze);
      gl.uniform1f(u.uAtmosphere ?? null, s.atmosphere);
      gl.uniform1f(u.uIntensity ?? null, s.intensity);
      gl.uniform4f(u.uShadow ?? null, shade.x * width, shade.y * height, shade.presence, 16);
      gl.uniform4fv(u.uPulses ?? null, pulseData(pulses, pulses4));
      gl.uniform2f(u.uIntro ?? null, eased * 2.6, smoother(opening / 0.5));
      gl.uniform1f(u.uLight ?? null, light ? 1 : 0);
      gl.uniform1f(u.uOpacity ?? null, s.opacity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const settling =
        Math.abs(aim.x - aimX) > 1e-4 ||
        Math.abs(aim.y - aimY) > 1e-4 ||
        (shade.presence > 1e-3 &&
          Math.abs(shade.x - pointer.x) + Math.abs(shade.y - pointer.y) > 1e-4) ||
        Math.abs((shading ? 1 : 0) - shade.presence) > 1e-3 ||
        pulses.length > 0;
      const busy = (s.speed > 0 && !reduced) || opening < 1 || settling;
      if (busy && visible && pageVisible) raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (raf !== 0 || lost || !visible || !pageVisible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const resize = () => {
      resizePending = true;
      wake();
    };
    wakeRef.current = resize;

    const locate = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) / Math.max(1, rect.width),
        y: (event.clientY - rect.top) / Math.max(1, rect.height),
        inside:
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom,
      };
    };
    const onPointerMove = (event: PointerEvent) => {
      const spot = locate(event);
      if (!pointer.inside && spot.inside) {
        shade.x = spot.x;
        shade.y = spot.y;
      }
      pointer.x = spot.x;
      pointer.y = spot.y;
      pointer.inside = spot.inside;
      pointer.seen = true;
      wake();
    };
    const onPointerDown = (event: PointerEvent) => {
      const s = settingsRef.current;
      if (!locate(event).inside || !s.clickPulse || reduced) return;
      pulses.push({ age: 0 });
      if (pulses.length > MAX_PULSES) pulses.shift();
      wake();
    };
    const onLeave = () => {
      pointer.inside = false;
      wake();
    };
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") onLeave();
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("pointercancel", onPointerUp, { passive: true });
    root.addEventListener("pointerleave", onLeave);

    const onLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onRestored = () => setGeneration((value) => value + 1);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    const intersection = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      wake();
    });
    intersection.observe(container);

    const onVisibility = () => {
      pageVisible = document.visibilityState !== "hidden";
      wake();
    };
    document.addEventListener("visibilitychange", onVisibility);

    // The ink follows the page's mode: a choice made on <html>, or else the browser's scheme.
    const onScheme = () => {
      scheme = resolveScheme(root.style.colorScheme, root.getAttribute("data-theme"), dark.matches);
      wake();
    };
    const themeObserver = new MutationObserver(onScheme);
    themeObserver.observe(root, {
      attributes: true,
      attributeFilter: ["style", "class", "data-theme"],
    });
    dark.addEventListener("change", onScheme);

    resize();

    return () => {
      cancelAnimationFrame(raf);
      wakeRef.current = null;
      resizeObserver.disconnect();
      intersection.disconnect();
      themeObserver.disconnect();
      dark.removeEventListener("change", onScheme);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      root.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (!gl.isContextLost()) {
        gl.deleteVertexArray(vao);
        gl.deleteProgram(shader.program);
      }
    };
  }, [generation]);

  return (
    <div
      ref={containerRef}
      {...stylex.props(styles.box)}
      {...(props.className === undefined ? {} : { className: props.className })}
    >
      <canvas ref={canvasRef} aria-hidden="true" {...stylex.props(styles.canvas)} />
    </div>
  );
};
