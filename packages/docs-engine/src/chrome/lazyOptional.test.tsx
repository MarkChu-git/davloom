import { act, render } from "@testing-library/react";
import { Suspense } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { lazyOptional } from "./lazyOptional";

const Mark = ({ text }: { text: string }) => <p>{text}</p>;

/** Renders the part under a boundary whose fallback says when the part waited for its code. */
const shown = (element: React.ReactNode) =>
  render(<Suspense fallback={<p>waiting</p>}>{element}</Suspense>).container;

describe("lazyOptional", () => {
  it("waits for its code before it shows", () => {
    const Part = lazyOptional(() => new Promise<typeof Mark>(() => undefined));
    expect(shown(<Part text="never" />).textContent).toBe("waiting");
  });

  it.each([
    ["its code", () => Promise.resolve(Mark), "Mark text"],
    ["nothing when its code cannot be fetched", () => Promise.reject(new Error("gone")), ""],
  ])("shows %s once the load settles", async (_, load, text) => {
    const Part = lazyOptional(load);
    let container: HTMLElement | undefined;
    await act(async () => {
      container = shown(<Part text="Mark text" />);
    });
    expect(container?.textContent).toBe(text);
  });

  it("loads its code once, from the first render or from preload", async () => {
    const load = vi.fn(() => Promise.resolve(Mark));
    const Part = lazyOptional(load);
    Part.preload();
    Part.preload();
    shown(<Part text="one" />);
    shown(<Part text="two" />);
    await act(async () => undefined);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not wait at all once preloaded code has come", async () => {
    const Part = lazyOptional(() => Promise.resolve(Mark));
    Part.preload();
    await act(async () => undefined);
    // A boundary's first render shows the part, which `lazy` would suspend once more.
    expect(shown(<Part text="at once" />).textContent).toBe("at once");
    expect(renderToString(<Part text="prerendered" />)).toBe("<p>prerendered</p>");
  });
});
