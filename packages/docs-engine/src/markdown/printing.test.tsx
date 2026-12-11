import { act, cleanup, render, screen } from "@testing-library/react";
import { Profiler, useState } from "react";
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

/** Whether each accordion section is open, in order. */
const expanded = () =>
  screen.getAllByRole("button").map((button) => button.getAttribute("aria-expanded") === "true");
const section = (title: string) => screen.getByRole("button", { name: title });

/** A counter that keeps its count only while it stays on the page. */
const Field = ({ name }: { name: string }) => {
  const [count, setCount] = useState(0);
  return (
    <button type="button" aria-label={`Count in ${name}`} onClick={() => setCount(count + 1)}>
      {count}
    </button>
  );
};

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

  it.each([
    ["addEventListener", true],
    ["addListener, in an older browser", false],
  ])("follows the print media query of a print preview, by %s", (_, modern) => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const add = (listener: (event: MediaQueryListEvent) => void) => listeners.add(listener);
    const remove = (listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener);
    const media = modern
      ? {
          matches: false,
          addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
            add(listener),
          removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
            remove(listener),
        }
      : { matches: false, addListener: add, removeListener: remove };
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
    expect(listeners.size).toBe(1);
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
    for (const button of screen.getAllByRole("button")) {
      expect(button.getAttribute("aria-expanded")).toBe("true");
    }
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
    "prints every %s accordion section open, then gives back what the reader had open",
    (type) => {
      render(<Accordions type={type} items={ITEMS} />);
      expect(expanded()).toEqual([true, false, false]);
      // The reader closes Install and opens Update.
      act(() => section("Install").click());
      act(() => section("Update").click());
      expect(expanded()).toEqual([false, true, false]);
      fire("beforeprint");
      expect(expanded()).toEqual([true, true, true]);
      for (const item of ITEMS) expect(screen.getByText(item.content)).toBeTruthy();
      fire("afterprint");
      expect(expanded()).toEqual([false, true, false]);
    },
  );

  it("keeps what a reader typed in an accordion section and in a tab across a print", () => {
    const items = [
      { title: "Note", open: true, content: <Field name="accordion" /> },
      { title: "More", open: false, content: "More text." },
    ];
    const tabs = [
      { label: "First", content: <Field name="tab" /> },
      { label: "Second", content: "Second text." },
    ];
    render(
      <>
        <Accordions items={items} />
        <PersistedTabs group="typed" items={tabs} />
      </>,
    );
    for (const name of ["accordion", "tab"]) {
      act(() => screen.getByRole("button", { name: `Count in ${name}` }).click());
    }
    fire("beforeprint");
    expect(screen.getByText("Second text.")).toBeTruthy();
    fire("afterprint");
    for (const name of ["accordion", "tab"]) {
      expect(screen.getByRole("button", { name: `Count in ${name}` }).textContent).toBe("1");
    }
  });

  it("prints every tab, each under its label, and returns to the chosen tab after", () => {
    render(<PersistedTabs group="os" items={TABS} />);
    expect(screen.getAllByRole("tab")).toHaveLength(TABS.length);
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    expect(screen.queryByText(TABS[1].content)).toBeNull();
    const inTabs = screen.getAllByText(TABS[1].label).length;
    fire("beforeprint");
    // The row of tabs is hidden by the print style sheet; every panel follows its label.
    for (const item of TABS) {
      expect(screen.getAllByText(item.label)).toHaveLength(inTabs + 1);
      expect(screen.getByText(item.content)).toBeTruthy();
    }
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    fire("afterprint");
    expect(screen.getAllByRole("tab")).toHaveLength(TABS.length);
    expect(screen.getAllByText(TABS[1].label)).toHaveLength(inTabs);
    expect(screen.getByText(TABS[0].content)).toBeTruthy();
    expect(screen.queryByText(TABS[1].content)).toBeNull();
  });

  it("prints only the chosen tab, under its label, when asked to", () => {
    render(<PersistedTabs group="os-chosen" items={TABS} printsChoiceOnly />);
    const inTabs = screen.getAllByText(TABS[0].label).length;
    fire("beforeprint");
    expect(screen.getAllByText(TABS[0].label)).toHaveLength(inTabs + 1);
    expect(screen.getByText(TABS[0].content)).toBeTruthy();
    for (const item of TABS.slice(1)) expect(screen.queryByText(item.content)).toBeNull();
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    fire("afterprint");
    expect(screen.getAllByText(TABS[0].label)).toHaveLength(inTabs);
  });
});
