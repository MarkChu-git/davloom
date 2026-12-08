import { act, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/** A page whose second formula appears when a button is pressed, as in a tab. */
const Page = ({ View }: { View: typeof import("./MathView").MathView }) => {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen(true)}>open</button>
      {open ? <View value="y^3" display="inline" /> : null}
      <View value="x^2" display="inline" />
    </div>
  );
};

afterEach(() => {
  vi.resetModules();
  document.body.innerHTML = "";
});

describe("a formula on a page that was prerendered", () => {
  it("stays as the server wrote it when the browser hydrates without the engine", async () => {
    vi.resetModules();
    const server = await import("./math");
    await server.loadMath();
    const { MathView } = await import("./MathView");
    const html = renderToString(
      <p>
        <MathView value="x^2" display="inline" />
        <MathView value={"\\frac{a}{b}"} display="block" />
      </p>,
    );
    expect(html).toContain("katex-display");

    // The browser's copy of the modules has not loaded the engine, as on a page that arrived whole.
    vi.resetModules();
    const browser = await import("./math");
    expect(browser.mathEngine()).toBeUndefined();
    const { MathView: HydratedMathView } = await import("./MathView");
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = html;
    const problems: unknown[] = [];
    await act(async () => {
      hydrateRoot(
        container,
        <p>
          <HydratedMathView value="x^2" display="inline" />
          <HydratedMathView value={"\\frac{a}{b}"} display="block" />
        </p>,
        { onRecoverableError: (error) => problems.push(error) },
      );
    });
    expect(problems).toEqual([]);
    expect(container.innerHTML).toBe(html);
    expect(browser.mathEngine()).toBeUndefined();
  });

  it("sets a formula that appears after hydration, such as one in a tab the reader opens", async () => {
    vi.resetModules();
    const server = await import("./math");
    await server.loadMath();
    const { MathView } = await import("./MathView");
    const html = renderToString(<MathView value="x^2" display="inline" />);

    vi.resetModules();
    const browser = await import("./math");
    const { MathView: Later } = await import("./MathView");
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = `<div><button>open</button>${html}</div>`;
    await act(async () => {
      hydrateRoot(container, <Page View={Later} />);
    });
    expect(browser.mathEngine()).toBeUndefined();
    await act(async () => {
      container.querySelector("button")?.click();
    });
    // Until the engine is in, the new formula shows as written; then KaTeX sets it.
    await vi.waitFor(() => expect(container.querySelectorAll(".katex")).toHaveLength(2));
    expect(browser.mathEngine()).toBeDefined();
    expect(container.textContent).not.toContain("$y^3$");
  });

  it("sets another formula when a hydrated one is given it, as when a tab shows another panel", async () => {
    vi.resetModules();
    const server = await import("./math");
    await server.loadMath();
    const { MathView } = await import("./MathView");
    const html = renderToString(<MathView value="aaa" display="block" />);

    vi.resetModules();
    const browser = await import("./math");
    const { MathView: Swapped } = await import("./MathView");
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = html;
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, <Swapped value="aaa" display="block" />);
    });
    expect(container.textContent).toContain("aaa");
    await act(async () => {
      root?.render(<Swapped value="bbb" display="block" />);
    });
    await vi.waitFor(() => expect(container.textContent).toContain("bbb"));
    expect(container.textContent).not.toContain("aaa");
    expect(browser.mathEngine()).toBeDefined();
  });
});
