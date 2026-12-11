/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAppearance } from "./appearance";
import { changeMode } from "./changeMode";
import { isTypingTarget, matchesHotKey, useHotKey } from "./hotkey";

// The keys that act anywhere on the page, and the change of color mode they and the buttons make.

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
});

const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

describe("a key that starts a shortcut", () => {
  it.each([
    ["d", { key: "d" }, true],
    ["d", { key: "D", shiftKey: true }, true],
    ["D", { key: "d" }, true],
    ["d", { key: "d", ctrlKey: true }, false],
    ["d", { key: "d", metaKey: true }, false],
    ["d", { key: "d", altKey: true }, false],
    ["d", { key: "e" }, false],
  ] as const)("%j for %j: %s", (hotKey, init, matches) => {
    expect(matchesHotKey(hotKey, key(init))).toBe(matches);
  });

  it("may be a test of the event", () => {
    const test = vi.fn((event: KeyboardEvent) => event.altKey);
    expect(matchesHotKey(test, key({ key: "x", altKey: true }))).toBe(true);
    expect(matchesHotKey(test, key({ key: "x" }))).toBe(false);
  });
});

describe("where the reader is typing", () => {
  it.each([
    ["input", true],
    ["textarea", true],
    ["select", true],
    ["button", false],
    ["p", false],
  ])("in a %s: %s", (tag, typing) => {
    const element = document.createElement(tag);
    document.body.append(element);
    expect(isTypingTarget(element)).toBe(typing);
  });

  it("in an editable element and anywhere in a dialog, but not outside the page's elements", () => {
    const editable = document.createElement("p");
    // jsdom does not compute it from contenteditable.
    Object.defineProperty(editable, "isContentEditable", { value: true });
    const dialog = document.createElement("section");
    dialog.setAttribute("role", "dialog");
    const inside = document.createElement("button");
    dialog.append(inside);
    document.body.append(editable, dialog);
    expect(isTypingTarget(editable)).toBe(true);
    expect(isTypingTarget(inside)).toBe(true);
    expect(isTypingTarget(window)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

const Listener = ({
  onKey,
  enabled,
}: {
  onKey: (event: KeyboardEvent) => void;
  enabled: boolean;
}) => {
  useHotKey(onKey, enabled);
  return <input aria-label="field" />;
};

describe("a key listened for on the whole page", () => {
  it("is heard on the page, but not in a field, while composing or when another handler took it", () => {
    const onKey = vi.fn();
    const { getByLabelText } = render(<Listener onKey={onKey} enabled />);
    fireEvent.keyDown(document.body, { key: "d" });
    expect(onKey).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(getByLabelText("field"), { key: "d" });
    fireEvent.keyDown(document.body, { key: "d", isComposing: true });
    const taken = key({ key: "d", cancelable: true });
    taken.preventDefault();
    window.dispatchEvent(taken);
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it("is not heard while turned off, nor once the component is gone", () => {
    const onKey = vi.fn();
    const { rerender, unmount } = render(<Listener onKey={onKey} enabled={false} />);
    fireEvent.keyDown(document.body, { key: "d" });
    expect(onKey).not.toHaveBeenCalled();
    rerender(<Listener onKey={onKey} enabled />);
    fireEvent.keyDown(document.body, { key: "d" });
    expect(onKey).toHaveBeenCalledTimes(1);
    unmount();
    fireEvent.keyDown(document.body, { key: "d" });
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it("calls the newest handler it was given", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Listener onKey={first} enabled />);
    rerender(<Listener onKey={second} enabled />);
    fireEvent.keyDown(document.body, { key: "d" });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe("a change of color mode", () => {
  const motion = (reduced: boolean) =>
    vi.spyOn(window, "matchMedia").mockImplementation((query: string): MediaQueryList => ({
      matches: reduced && query.includes("reduce"),
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }));

  const withTransitions = () => {
    const start = vi.fn((update: () => void) => {
      update();
    });
    Object.defineProperty(document, "startViewTransition", { value: start, configurable: true });
    return start;
  };

  it.each([
    // transition asked, browser has them, reader wants motion → faded
    [true, true, false, true],
    [true, true, true, false],
    [true, false, false, false],
    [false, true, false, false],
  ])(
    "with transition %s, View Transitions %s, less motion %s: faded %s",
    (transition, supported, reduced, faded) => {
      motion(reduced);
      const start = supported ? withTransitions() : undefined;
      const appearance = createAppearance("change-mode-test");
      const setMode = vi.spyOn(appearance, "setMode");
      changeMode(appearance, "dark", transition);
      expect(setMode).toHaveBeenCalledWith("dark");
      expect(start?.mock.calls.length ?? 0).toBe(faded ? 1 : 0);
    },
  );
});
