import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LightRays from "./LightRays";

const getContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext");

afterEach(() => {
  if (getContext) Object.defineProperty(HTMLCanvasElement.prototype, "getContext", getContext);
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ACTIVE_UNIFORMS = 35718;

/** A WebGL2 context that accepts every call and counts the draws. */
const fakeGl = () => {
  const draws = vi.fn();
  const gl = new Proxy(
    {
      drawArrays: draws,
      getShaderParameter: () => true,
      getProgramParameter: (_: unknown, p: number) => (p === ACTIVE_UNIFORMS ? 0 : true),
      isContextLost: () => false,
    },
    {
      get: (target, key) =>
        key in target
          ? Reflect.get(target, key)
          : typeof key === "string" && /^[A-Z_0-9]+$/.test(key)
            ? key === "ACTIVE_UNIFORMS"
              ? ACTIVE_UNIFORMS
              : 1
            : () => ({}),
    },
  );
  return { gl, draws };
};

const stubBrowser = (gl: unknown) => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: () => gl,
  });
  return frames;
};

describe("LightRays, as published", () => {
  it("draws frames, follows the pointer and clicks, and cleans up", async () => {
    const { gl, draws } = fakeGl();
    const frames = stubBrowser(gl);
    const { container, unmount } = render(<LightRays raysColor="#f2f4ff" />);
    expect(container.querySelector("canvas")).not.toBeNull();
    await act(async () => {
      for (let tick = 0; tick < 4; tick++) frames.shift()?.(1000 + tick * 16);
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 10, clientY: 10 }));
      window.dispatchEvent(new PointerEvent("pointerdown", { clientX: 10, clientY: 10 }));
      frames.shift()?.(1100);
    });
    expect(draws).toHaveBeenCalled();
    unmount();
  });

  it("leaves the canvas empty where there is no WebGL2", () => {
    stubBrowser(null);
    const { container } = render(<LightRays />);
    expect(container.querySelector("canvas")).not.toBeNull();
  });
});
