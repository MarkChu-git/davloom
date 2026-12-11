import { act, render } from "@testing-library/react";
import { Suspense } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { lazyOptional } from "./lazyOptional";

const Mark = ({ text }: { text: string }) => <p>{text}</p>;
const Failed = ({ text }: { text: string }) => <p>unavailable: {text}</p>;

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

  it("shows the part it was given for a failed load, with the same props", async () => {
    const Part = lazyOptional(() => Promise.reject<typeof Mark>(new Error("gone")), Failed);
    let container: HTMLElement | undefined;
    await act(async () => {
      container = shown(<Part text="links" />);
    });
    expect(container?.textContent).toBe("unavailable: links");
  });

  it("loads again on retry after a failed load, and not after one that worked", async () => {
    const load = vi
      .fn<() => Promise<typeof Mark>>()
      .mockRejectedValueOnce(new Error("gone"))
      .mockResolvedValue(Mark);
    const Part = lazyOptional(load);
    // Before any load, retry has nothing to try again.
    Part.retry();
    expect(load).not.toHaveBeenCalled();
    let view: ReturnType<typeof render> | undefined;
    await act(async () => {
      view = render(
        <Suspense fallback={<p>waiting</p>}>
          <Part text="back" />
        </Suspense>,
      );
    });
    expect(view?.container.textContent).toBe("");
    // A render after the failure does not fetch again by itself.
    view?.rerender(
      <Suspense fallback={<p>waiting</p>}>
        <Part text="back" />
      </Suspense>,
    );
    expect(load).toHaveBeenCalledTimes(1);
    Part.retry();
    await act(async () => {
      view?.rerender(
        <Suspense fallback={<p>waiting</p>}>
          <Part text="back" />
        </Suspense>,
      );
    });
    expect(view?.container.textContent).toBe("back");
    Part.retry();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
