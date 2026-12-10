import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { DocCode } from "./DocCode";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const view = (props: Parameters<typeof DocCode>[0]) =>
  render(
    <DocsEngineProvider locale="en">
      <DocCode {...props} />
    </DocsEngineProvider>,
  );

describe("a fenced code block of the documentation", () => {
  it.each(["bash", "sh", "toml", "text", undefined])(
    "keeps its lines whole for a fence of %s, so a phone scrolls it sideways",
    (language) => {
      const code = "first line\n  ▼        ▼\nlast line";
      const { container } = view({ code, language });
      const block = container.querySelector("pre");
      if (block === null) throw new Error("no code block");
      expect(block.textContent).toContain("▼        ▼");
      expect(getComputedStyle(block).whiteSpace).not.toBe("pre-wrap");
    },
  );

  it("has no bar when it names no language and has no title", () => {
    const { container } = view({ code: "plain" });
    expect(container.querySelector("svg path[fill]")).toBeNull();
    // The copy button is the code block's own, beside the code.
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it.each([
    ["with no bar", undefined],
    ["with a bar", "astro.config.mjs"],
  ])("has no copy button %s when the fence says noCopy", (_name, title) => {
    view({ code: "export default {};", language: "js", title, noCopy: true });
    expect(screen.queryByRole("button", { name: "Copy code" })).toBeNull();
  });

  it("numbers its lines from the line the fence names", () => {
    const { container } = view({
      code: "a\nb\nc",
      language: "js",
      lineNumbers: true,
      startLine: 4,
      lines: [2],
    });
    const numbers = [...container.querySelectorAll("[data-line]")].map((line) =>
      line.getAttribute("data-line"),
    );
    expect(numbers).toEqual(["4", "5", "6"]);
  });

  it("has a bar with the logo and the name of its language", () => {
    const { container } = view({ code: "echo hi", language: "bash" });
    expect(screen.getByText("Bash")).toBeTruthy();
    const logo = container.querySelector("svg path[fill]");
    expect(logo?.getAttribute("fill")).toContain("#4EAA25");
    expect(logo?.closest("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the title in place of the name, with the logo of its language", () => {
    const { container } = view({ code: "{}", language: "json", title: "package.json" });
    expect(screen.getByText("package.json")).toBeTruthy();
    expect(screen.queryByText("JSON")).toBeNull();
    expect(container.querySelector("svg path[fill]")).not.toBeNull();
  });

  it("takes the logo from the extension of the title when the fence names no language", () => {
    const { container } = view({ code: "let a = 1;", title: "main.ts" });
    expect(screen.getByText("main.ts")).toBeTruthy();
    expect(container.querySelector("svg path[fill]")?.getAttribute("fill")).toContain("#3178C6");
  });

  it("has a file glyph for a title without a known extension, and for a language without a logo", () => {
    const { container, rerender } = view({ code: "x", title: "Makefile" });
    expect(screen.getByText("Makefile")).toBeTruthy();
    expect(container.querySelector("svg path[fill]")).toBeNull();
    rerender(
      <DocsEngineProvider locale="en">
        <DocCode code="x" language="brainfuck" />
      </DocsEngineProvider>,
    );
    expect(screen.getByText("brainfuck")).toBeTruthy();
    expect(container.querySelector("svg path[fill]")).toBeNull();
  });

  it("names a diff as one", () => {
    view({ code: "+a\n-b", language: "ts", diff: true });
    expect(screen.getByText("TypeScript diff")).toBeTruthy();
    cleanup();
    view({ code: "+a\n-b", diff: true });
    expect(screen.getByText("diff")).toBeTruthy();
  });

  it("copies the code, says so for two seconds, and then is as it was", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    view({ code: "echo hi", language: "bash" });
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith("echo hi");
    expect(screen.getByRole("button", { name: "Copied to clipboard" })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Copy code" })).toBeTruthy();
  });

  it("does nothing, and does not throw, where the page has no clipboard", () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    view({ code: "echo hi", language: "bash" });
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    expect(screen.getByRole("button", { name: "Copy code" })).toBeTruthy();
  });

  it("stays as it was when the browser refuses the clipboard", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("no"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    view({ code: "echo hi", language: "bash" });
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Copy code" })).toBeTruthy();
  });
});
