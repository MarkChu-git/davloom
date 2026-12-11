import { act, cleanup, render, screen } from "@testing-library/react";
import { Profiler } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Accordions } from "./Accordions";
import { PersistedTabs } from "./PersistedTabs";
import { usePrinting } from "./printing";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(() => localStorage.clear());

const ITEMS = [
  { title: "Install", open: true, content: "Run the installer." },
  { title: "Update", open: false, content: "Run the updater." },
  { title: "Remove", open: false, content: "Delete the folder." },
] as const;

const TABS = [
  { label: "macOS", content: "Open Finder." },
  { label: "Windows", content: "Open Explorer." },
  { label: "Linux", content: "Open a file manager." },
] as const;

const fire = (type: "beforeprint" | "afterprint") =>
  act(() => {
    window.dispatchEvent(new Event(type));
  });

const Probe = () => <span>{usePrinting() ? "printing" : "on screen"}</span>;

describe("printing", () => {
  it("is false until the browser prints, and false again after", () => {
    render(<Probe />);
    expect(screen.getByText("on screen")).toBeTruthy();
    fire("beforeprint");
    expect(screen.getByText("printing")).toBeTruthy();
    fire("afterprint");
    expect(screen.getByText("on screen")).toBeTruthy();
  });

  it("follows the print events in a browser with no media queries", () => {
    vi.stubGlobal("matchMedia", undefined);
    render(<Probe />);
    expect(screen.getByText("on screen")).toBeTruthy();
    fire("beforeprint");
    expect(screen.getByText("printing")).toBeTruthy();
    fire("afterprint");
  });

  it("is on screen in a page drawn on the server", () => {
    expect(renderToStaticMarkup(<Probe />)).toBe("<span>on screen</span>");
  });

  it("draws once for two starts, and once for two ends", () => {
    const onRender = vi.fn();
    render(
      <Profiler id="probe" onRender={onRender}>
        <Probe />
      </Profiler>,
    );
    const drawn = () => onRender.mock.calls.length;
    const first = drawn();
    fire("beforeprint");
    fire("beforeprint");
    expect(drawn()).toBe(first + 1);
    fire("afterprint");
    fire("afterprint");
    expect(drawn()).toBe(first + 2);
  });

  it("follows the print media query of a print preview", () => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const media = {
      matches: false,
      addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.add(listener),
      removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.delete(listener),
    };
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => media),
    );
    const change = (matches: boolean) =>
      act(() => {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only `matches` is read
        for (const listener of listeners) listener({ matches } as MediaQueryListEvent);
      });
    const { unmount } = render(<Probe />);
    expect(window.matchMedia).toHaveBeenCalledWith("print");
    change(true);
    expect(screen.getByText("printing")).toBeTruthy();
    change(false);
    expect(screen.getByText("on screen")).toBeTruthy();
    unmount();
    expect(listeners.size).toBe(0);
  });

  it("prints a block that appears while the page is printing, as one already there", () => {
    const { rerender } = render(<Probe />);
    fire("beforeprint");
    rerender(
      <>
        <Probe />
        <Accordions items={ITEMS} />
      </>,
    );
    expect(screen.getByText("printing")).toBeTruthy();
    expect(screen.getByText(ITEMS[2].content)).toBeTruthy();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    fire("afterprint");
  });

  it("starts printing when the print preview is already open as the page loads", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    render(<Probe />);
    expect(screen.getByText("printing")).toBeTruthy();
  });

  it("is on screen again after the last block that asked leaves the page", () => {
    const { unmount } = render(<Probe />);
    fire("beforeprint");
    unmount();
    render(<Probe />);
    expect(screen.getByText("on screen")).toBeTruthy();
  });

  it("stops listening when the component leaves the page", () => {
    const { unmount } = render(<Probe />);
    unmount();
    // Nothing is left to update: an event after the unmount changes nothing and throws nothing.
    expect(() => fire("beforeprint")).not.toThrow();
  });

  it.each([["multiple" as const], ["single" as const]])(
    "prints every %s accordion section open, each under its title",
    (type) => {
      render(<Accordions type={type} items={ITEMS} />);
      expect(screen.getAllByRole("button")).toHaveLength(ITEMS.length);
      fire("beforeprint");
      expect(screen.queryAllByRole("button")).toHaveLength(0);
      for (const item of ITEMS) {
        expect(screen.getByText(item.title)).toBeTruthy();
        expect(screen.getByText(item.content)).toBeTruthy();
      }
      fire("afterprint");
      expect(screen.getAllByRole("button")).toHaveLength(ITEMS.length);
    },
  );

  it("prints every tab, each under its label, and returns to the chosen tab after", () => {
    render(<PersistedTabs group="os" items={TABS} />);
    expect(screen.getAllByRole("tab")).toHaveLength(TABS.length);
    expect(screen.queryByText(TABS[1].content)).toBeNull();
    fire("beforeprint");
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    for (const item of TABS) {
      expect(screen.getByText(item.label)).toBeTruthy();
      expect(screen.getByText(item.content)).toBeTruthy();
    }
    fire("afterprint");
    expect(screen.getAllByRole("tab")).toHaveLength(TABS.length);
    expect(screen.getByText(TABS[0].content)).toBeTruthy();
    expect(screen.queryByText(TABS[1].content)).toBeNull();
  });
});
