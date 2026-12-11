import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isLeaving,
  ROUTER_RELOAD_NOTE,
  staysAfterLeave,
  STAY_CHECK_MS,
  watchingLeave,
  watchingLeaveDuringMoves,
  type MovingRouter,
} from "./leaving";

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
    const first = held();
    const second = held();
    const both = Promise.all([watchingLeave(first.load), watchingLeave(second.load)]);
    first.release();
    await Promise.resolve();
    // One load still runs: a leave now counts.
    window.dispatchEvent(new Event("beforeunload"));
    expect(isLeaving()).toBe(true);
    window.dispatchEvent(new Event("pageshow"));
    second.release();
    await both;
    window.dispatchEvent(new Event("beforeunload"));
    expect(isLeaving()).toBe(false);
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

  it("stays when it is still here a while after a leave that did not happen", async () => {
    vi.useFakeTimers();
    const { load, release } = held();
    const watched = watchingLeave(load);
    window.dispatchEvent(new Event("beforeunload"));
    vi.advanceTimersByTime(STAY_CHECK_MS - 1);
    expect(isLeaving()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isLeaving()).toBe(false);
    release();
    await watched;
  });

  it("is still leaving after a moment once the page is hidden", async () => {
    vi.useFakeTimers();
    const { load, release } = held();
    const watched = watchingLeave(load);
    window.dispatchEvent(new Event("beforeunload"));
    window.dispatchEvent(new Event("pagehide"));
    vi.advanceTimersByTime(STAY_CHECK_MS);
    expect(isLeaving()).toBe(true);
    release();
    await watched;
  });

  it("passes on what the load gives, or how it failed", async () => {
    await expect(watchingLeave(() => Promise.resolve("text"))).resolves.toBe("text");
    await expect(watchingLeave(() => Promise.reject(new Error("gone")))).rejects.toThrow("gone");
  });

  it("stays at once when the browser is not leaving it", async () => {
    await expect(staysAfterLeave()).resolves.toBe(true);
  });

  it("stays, after a moment, when the browser started to leave and did not", async () => {
    vi.useFakeTimers();
    const { load, release } = held();
    const watched = watchingLeave(load);
    // A download link, or a leave another handler cancelled: nothing says the page stayed.
    window.dispatchEvent(new Event("beforeunload"));
    release();
    await watched;
    const stays = staysAfterLeave();
    await vi.advanceTimersByTimeAsync(STAY_CHECK_MS);
    await expect(stays).resolves.toBe(true);
    // It counts as staying from then on: the next failure does not wait again.
    expect(isLeaving()).toBe(false);
  });

  it("goes when the browser hides it for the next page meanwhile", async () => {
    vi.useFakeTimers();
    const { load, release } = held();
    const watched = watchingLeave(load);
    window.dispatchEvent(new Event("beforeunload"));
    release();
    await watched;
    const stays = staysAfterLeave();
    window.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(STAY_CHECK_MS);
    await expect(stays).resolves.toBe(false);
  });
});

/** A router whose moves the test starts and settles. */
const movingRouter = () => {
  const listeners = new Map<string, () => void>();
  const router: MovingRouter = {
    subscribe: (event, listener) => {
      listeners.set(event, listener);
      return () => listeners.delete(event);
    },
  };
  watchingLeaveDuringMoves(router);
  return {
    start: () => listeners.get("onBeforeNavigate")?.(),
    settle: () => listeners.get("onResolved")?.(),
  };
};

describe("the router's reload for a route's script that did not import", () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  it("is held off while the browser leaves during a move, and only then", async () => {
    vi.useFakeTimers();
    const moves = movingRouter();
    moves.start();
    window.dispatchEvent(new Event("beforeunload"));
    // The router finds its note, and does not pull the reader back to the page they leave.
    expect(sessionStorage.getItem(ROUTER_RELOAD_NOTE)).not.toBeNull();
    // The page stayed: the router's reload after a deploy works again.
    await vi.advanceTimersByTimeAsync(STAY_CHECK_MS);
    expect(sessionStorage.getItem(ROUTER_RELOAD_NOTE)).toBeNull();
    moves.settle();
    window.dispatchEvent(new Event("beforeunload"));
    expect(sessionStorage.getItem(ROUTER_RELOAD_NOTE)).toBeNull();
  });

  it("keeps the router's own note, which says it has already reloaded once", async () => {
    vi.useFakeTimers();
    sessionStorage.setItem(ROUTER_RELOAD_NOTE, "1");
    const moves = movingRouter();
    moves.start();
    window.dispatchEvent(new Event("beforeunload"));
    await vi.advanceTimersByTimeAsync(STAY_CHECK_MS);
    expect(sessionStorage.getItem(ROUTER_RELOAD_NOTE)).toBe("1");
    moves.settle();
  });

  it("is taken back when the page comes back from the back-forward cache", () => {
    const moves = movingRouter();
    moves.start();
    window.dispatchEvent(new Event("beforeunload"));
    window.dispatchEvent(new Event("pageshow"));
    expect(sessionStorage.getItem(ROUTER_RELOAD_NOTE)).toBeNull();
    moves.settle();
  });
});
