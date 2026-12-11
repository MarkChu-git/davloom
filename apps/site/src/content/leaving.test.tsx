import { afterEach, describe, expect, it, vi } from "vitest";
import { isLeaving, LEAVE_WINDOW_MS, watchingLeave } from "./leaving";

/** A load that waits until the test lets it go. */
const held = () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  return { load: () => promise, release: () => resolve() };
};

afterEach(() => {
  window.dispatchEvent(new Event("pageshow"));
  vi.useRealTimers();
});

describe("a page the browser leaves", () => {
  it("is leaving once the browser starts to leave it during a load", async () => {
    const { load, release } = held();
    const watched = watchingLeave(load);
    expect(isLeaving()).toBe(false);
    window.dispatchEvent(new Event("beforeunload"));
    expect(isLeaving()).toBe(true);
    release();
    await watched;
  });

  it("does not listen for the browser leaving while it loads nothing", async () => {
    const listen = vi.spyOn(window, "addEventListener");
    const unlisten = vi.spyOn(window, "removeEventListener");
    const first = held();
    const second = held();
    const both = Promise.all([watchingLeave(first.load), watchingLeave(second.load)]);
    first.release();
    second.release();
    await both;
    expect(listen.mock.calls.filter(([type]) => type === "beforeunload")).toHaveLength(1);
    expect(unlisten.mock.calls.filter(([type]) => type === "beforeunload")).toHaveLength(1);
    window.dispatchEvent(new Event("beforeunload"));
    expect(isLeaving()).toBe(false);
    listen.mockRestore();
    unlisten.mockRestore();
  });

  it("is leaving once the page is hidden for the next one", () => {
    window.dispatchEvent(new Event("pagehide"));
    expect(isLeaving()).toBe(true);
  });

  it("stays when the reader comes back to it from the back-forward cache", () => {
    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("pageshow"));
    expect(isLeaving()).toBe(false);
  });

  it("stays when it is still here a while after a leave that did not happen", () => {
    vi.useFakeTimers();
    window.dispatchEvent(new Event("pagehide"));
    vi.advanceTimersByTime(LEAVE_WINDOW_MS);
    expect(isLeaving()).toBe(false);
  });

  it("passes on what the load gives, or how it failed", async () => {
    await expect(watchingLeave(() => Promise.resolve("text"))).resolves.toBe("text");
    await expect(watchingLeave(() => Promise.reject(new Error("gone")))).rejects.toThrow("gone");
  });
});
