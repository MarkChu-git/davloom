import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Landing } from "./Landing";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The rays are decoration: the canvas of the light, which loads once the page has been idle. */
const rays = (container: HTMLElement) => container.querySelector("canvas");

describe("the hero backdrop", () => {
  it("starts the light rays once the browser is idle", async () => {
    const callbacks: (() => void)[] = [];
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => callbacks.push(callback));
    vi.stubGlobal("cancelIdleCallback", cancel);
    const { container, unmount } = render(<Landing />);
    expect(rays(container)).toBeNull();
    expect(callbacks).toHaveLength(1);
    await act(async () => {
      callbacks[0]?.();
    });
    expect(await screen.findByRole("heading", { level: 1 })).toBeDefined();
    await vi.waitFor(() => expect(rays(container)).not.toBeNull());
    unmount();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("falls back to a timer where there is no idle callback", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    const { container, unmount } = render(<Landing />);
    expect(rays(container)).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    await vi.waitFor(() => expect(rays(container)).not.toBeNull());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the timer when the page goes away before it fires", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    const { unmount } = render(<Landing />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
