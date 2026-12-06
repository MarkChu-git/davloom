import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const rays = vi.fn((_props: { raysColor: string; lightMode: boolean; intensity: number }) => null);
vi.mock("./LightRays", () => ({
  default: (props: { raysColor: string; lightMode: boolean; intensity: number }) => rays(props),
}));

const { HeroRays } = await import("./HeroRays");

afterEach(() => {
  cleanup();
  rays.mockClear();
  document.documentElement.removeAttribute("style");
});

describe("the hero's light", () => {
  it("is white rays on the dark page", () => {
    document.documentElement.style.colorScheme = "dark";
    const { container } = render(<HeroRays />);
    expect(container.querySelector("[data-hero-light]")).not.toBeNull();
    expect(rays).toHaveBeenLastCalledWith({ raysColor: "#f2f4ff", lightMode: false, intensity: 1 });
  });

  it("is silver ink on the light page, and changes with the page", async () => {
    document.documentElement.style.colorScheme = "light";
    render(<HeroRays />);
    expect(rays).toHaveBeenLastCalledWith({ raysColor: "#6b7385", lightMode: true, intensity: 2 });
    await act(async () => {
      document.documentElement.style.colorScheme = "dark";
    });
    await vi.waitFor(() =>
      expect(rays).toHaveBeenLastCalledWith({
        raysColor: "#f2f4ff",
        lightMode: false,
        intensity: 1,
      }),
    );
  });
});
