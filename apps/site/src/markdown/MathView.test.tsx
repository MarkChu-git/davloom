import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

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
});
