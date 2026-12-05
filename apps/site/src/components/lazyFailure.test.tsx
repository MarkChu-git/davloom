import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The chunks of the two lazy parts cannot be fetched, as after a deploy that replaced them.
vi.mock("../effects/HeroLight", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

const { Landing } = await import("./Landing");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a chunk that cannot be fetched", () => {
  it("leaves the hero light out and keeps the page", async () => {
    const callbacks: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => callbacks.push(callback));
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const { container } = render(<Landing />);
    await act(async () => {
      callbacks[0]?.();
    });
    expect(await screen.findByRole("heading", { level: 1 })).toBeDefined();
    expect(container.querySelector("[data-hero-light]")).toBeNull();
  });
});
