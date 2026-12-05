import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Landing } from "./Landing";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The light is decoration: its box, which loads once the page has been idle. */
const light = (container: HTMLElement) => container.querySelector("[data-hero-light]");

describe("the hero backdrop", () => {
  it("starts the hero light once the browser is idle", async () => {
    const callbacks: (() => void)[] = [];
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => callbacks.push(callback));
    vi.stubGlobal("cancelIdleCallback", cancel);
    const { container, unmount } = render(<Landing />);
    expect(light(container)).toBeNull();
    expect(callbacks).toHaveLength(1);
    await act(async () => {
      callbacks[0]?.();
    });
    expect(await screen.findByRole("heading", { level: 1 })).toBeDefined();
    await vi.waitFor(() => expect(light(container)).not.toBeNull());
    unmount();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("falls back to a timer where there is no idle callback", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    const { container, unmount } = render(<Landing />);
    expect(light(container)).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    await vi.waitFor(() => expect(light(container)).not.toBeNull());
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

describe("the pictures of the Dashboard", () => {
  it("fetches the one in the first screen first, and the others when they are near", () => {
    vi.stubGlobal("requestIdleCallback", () => 0);
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const { container } = render(<Landing />);
    const pictures = [...container.querySelectorAll("picture img")];
    expect(pictures.length).toBeGreaterThanOrEqual(3);
    expect(pictures[0]?.getAttribute("fetchpriority")).toBe("high");
    expect(pictures[0]?.getAttribute("decoding")).toBe("sync");
    expect(pictures[0]?.getAttribute("loading")).toBeNull();
    for (const image of pictures.slice(1)) {
      expect(image.getAttribute("loading")).toBe("lazy");
      expect(image.getAttribute("fetchpriority")).toBeNull();
    }
  });
});
