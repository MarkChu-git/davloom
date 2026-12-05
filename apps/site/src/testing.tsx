import { RouterProvider } from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { getRouter } from "./router";

// A canceled animation's `finished` promise rejects, and browsers mark that rejection as handled
// (Web Animations, "cancel an animation"); happy-dom leaves it unhandled, which fails the run when
// Astryx cancels the animation of a control that leaves the page. This marks it handled, as
// browsers do.
// oxlint-disable-next-line typescript/unbound-method -- called below with the animation as `this`
const cancelAnimation = Animation.prototype.cancel;
function cancelHandled(this: Animation): void {
  this.finished.catch(() => undefined);
  cancelAnimation.call(this);
}

/** Registers, for the tests of the file that calls it, the setup that opening the whole site needs. */
export const setUpSite = (): void => {
  beforeEach(() => {
    Animation.prototype.cancel = cancelHandled;
    // As in the build: `vite dev` alone serves the StyleX stylesheet and runtime the head names.
    vi.stubEnv("DEV", false);
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
};

/** The whole site, as the browser loads it at `href`. */
export const openSite = async (href: string) => {
  window.history.replaceState(null, "", href);
  const router = getRouter();
  await router.load();
  render(<RouterProvider router={router} />);
  return router;
};
