/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAppearance } from "./appearance";
import { changeMode } from "./changeMode";
import { isField, isTypingTarget, matchesHotKey, useHotKey } from "./hotkey";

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

  it.each([
    ["menu", true],
    ["listbox", true],
    ["combobox", true],
    ["tree", true],
    ["grid", true],
    ["dialog", true],
    ["navigation", false],
    ["group", false],
  ])("anywhere in a widget with the role %s: %s", (role, typing) => {
    const widget = document.createElement("section");
    widget.setAttribute("role", role);
    const inside = document.createElement("button");
    widget.append(inside);
    document.body.append(widget);
    expect(isTypingTarget(inside)).toBe(typing);
    expect(isTypingTarget(widget)).toBe(typing);
    // A widget is not a field: a key with Ctrl or ⌘ held may still act there.
    expect(isField(inside)).toBe(false);
  });

  it.each([
    ["", true],
    ["true", true],
    ["plaintext-only", true],
    ["false", false],
  ])("inside an element with contenteditable=%j: %s", (value, typing) => {
    const editable = document.createElement("article");
    editable.setAttribute("contenteditable", value);
    const inside = document.createElement("strong");
    editable.append(inside);
    document.body.append(editable);
    expect(isField(inside)).toBe(typing);
    expect(isTypingTarget(inside)).toBe(typing);
  });

  it.each([
    ["input", true],
    ["textarea", true],
    ["select", true],
    ["button", false],
    ["a", false],
  ])("a %s is a field: %s", (tag, field) => {
    const element = document.createElement(tag);
    document.body.append(element);
    expect(isField(element)).toBe(field);
    expect(isField(null)).toBe(false);
    expect(isField(window)).toBe(false);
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

  it("is heard once while held down, not for each repeat", () => {
    const onKey = vi.fn();
    render(<Listener onKey={onKey} enabled />);
    fireEvent.keyDown(document.body, { key: "d" });
    fireEvent.keyDown(document.body, { key: "d", repeat: true });
    fireEvent.keyDown(document.body, { key: "d", repeat: true });
    expect(onKey).toHaveBeenCalledTimes(1);
  });

  it.each(["menu", "listbox", "combobox", "tree", "grid"])(
    "is not heard in a widget with the role %s, whose keys move through its items",
    (role) => {
      const onKey = vi.fn();
      render(<Listener onKey={onKey} enabled />);
      const widget = document.createElement("ul");
      widget.setAttribute("role", role);
      const item = document.createElement("li");
      item.tabIndex = 0;
      widget.append(item);
      document.body.append(widget);
      fireEvent.keyDown(item, { key: "d" });
      expect(onKey).not.toHaveBeenCalled();
    },
  );

  it("is not heard in editable text", () => {
    const onKey = vi.fn();
    render(<Listener onKey={onKey} enabled />);
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const word = document.createElement("em");
    editable.append(word);
    document.body.append(editable);
    fireEvent.keyDown(word, { key: "d" });
    expect(onKey).not.toHaveBeenCalled();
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
