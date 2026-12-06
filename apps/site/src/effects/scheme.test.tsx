import { act, cleanup, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveScheme, usePageScheme, type Scheme } from "./scheme";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("style");
  document.documentElement.removeAttribute("data-theme");
});

const CASES: [string | null, string | null, boolean, Scheme][] = [
  ["light", "dark", true, "light"],
  ["dark", "light", false, "dark"],
  [" DARK ", null, false, "dark"],
  [null, "light", true, "light"],
  [null, "dark", false, "dark"],
  ["normal", "auto", true, "dark"],
  ["", "", false, "light"],
  [null, null, true, "dark"],
  [null, null, false, "light"],
];

describe("resolveScheme", () => {
  it.each(CASES)("reads %j, %j, prefers dark %j as %s", (inline, theme, dark, scheme) => {
    expect(resolveScheme(inline, theme, dark)).toBe(scheme);
  });
});

const Probe = () => <p data-testid="scheme">{usePageScheme()}</p>;

describe("usePageScheme", () => {
  it("follows the page's scheme as the visitor changes it", async () => {
    document.documentElement.style.colorScheme = "light";
    const { getByTestId } = render(<Probe />);
    expect(getByTestId("scheme").textContent).toBe("light");
    await act(async () => {
      document.documentElement.style.colorScheme = "dark";
    });
    await vi.waitFor(() => expect(getByTestId("scheme").textContent).toBe("dark"));
    await act(async () => {
      document.documentElement.style.colorScheme = "";
      document.documentElement.setAttribute("data-theme", "light");
    });
    await vi.waitFor(() => expect(getByTestId("scheme").textContent).toBe("light"));
  });

  it("follows the browser's scheme when the page names none, and stops listening on unmount", () => {
    let listener: (() => void) | undefined;
    const media = {
      matches: true,
      addEventListener: (_: string, fn: () => void) => (listener = fn),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal("matchMedia", () => media);
    const { getByTestId, unmount } = render(<Probe />);
    expect(getByTestId("scheme").textContent).toBe("dark");
    media.matches = false;
    act(() => listener?.());
    expect(getByTestId("scheme").textContent).toBe("light");
    unmount();
    expect(media.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("works where the browser has no media queries or mutation observers", () => {
    vi.stubGlobal("matchMedia", undefined);
    vi.stubGlobal("MutationObserver", undefined);
    const { getByTestId, unmount } = render(<Probe />);
    expect(getByTestId("scheme").textContent).toBe("light");
    unmount();
  });

  it("is dark in the prerendered page, before the browser says otherwise", () => {
    expect(renderToString(<Probe />)).toContain("dark");
  });
});
