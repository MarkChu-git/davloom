import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPOTLIGHT_DEFAULTS, SpotlightCard, attachSpotlight } from "./SpotlightCard";

/** A frame clock the test advances by hand. */
let queue = new Map<number, FrameRequestCallback>();
let nextId = 1;
let clock = 0;

const flush = (ms = 16, frames = 1) => {
  for (let i = 0; i < frames; i++) {
    clock += ms;
    const callbacks = [...queue.values()];
    queue.clear();
    act(() => {
      for (const callback of callbacks) callback(clock);
    });
  }
};
/** Runs frames until the loop stops by itself, and says how many it took. */
const settle = (ms = 16, limit = 200) => {
  let frames = 0;
  while (queue.size > 0 && frames < limit) {
    flush(ms);
    frames++;
  }
  return frames;
};

class FakeObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds = [0];
  disconnected = false;
  constructor(readonly callback: IntersectionObserverCallback) {
    observers.push(this);
  }
  observe() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
  disconnect() {
    this.disconnected = true;
  }
}
let observers: FakeObserver[] = [];
const entryFor = (isIntersecting: boolean): IntersectionObserverEntry => ({
  boundingClientRect: new DOMRect(),
  intersectionRatio: isIntersecting ? 1 : 0,
  intersectionRect: new DOMRect(),
  isIntersecting,
  rootBounds: null,
  target: document.body,
  time: 0,
});
const intersect = (isIntersecting: boolean) => {
  for (const observer of observers) {
    act(() => observer.callback([entryFor(isIntersecting)], observer));
  }
};

type MotionListener = (event: MediaQueryListEvent) => void;
let motionListeners: MotionListener[] = [];
let reduce = false;
const stubMotion = () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce,
    media: query,
    addEventListener: (_: string, listener: MotionListener) => motionListeners.push(listener),
    removeEventListener: (_: string, listener: MotionListener) => {
      motionListeners = motionListeners.filter((l) => l !== listener);
    },
  }));
};

const BOX = { left: 100, top: 100, width: 200, height: 100 };
const boxOf = (element: Element, box = BOX) => {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(
    new DOMRect(box.left, box.top, box.width, box.height),
  );
};

const move = (clientX: number, clientY: number, init: PointerEventInit = {}) =>
  act(() => {
    window.dispatchEvent(new PointerEvent("pointermove", { clientX, clientY, ...init }));
  });

const mount = (props: Parameters<typeof SpotlightCard>[0] = {}) => {
  const view = render(
    <SpotlightCard data-testid="card" {...props}>
      <button type="button">Inside</button>
      <p>Hello</p>
    </SpotlightCard>,
  );
  const card = screen.getByTestId("card");
  boxOf(card);
  return { ...view, card };
};
const prop = (card: HTMLElement, name: string) => card.style.getPropertyValue(name);

beforeEach(() => {
  queue = new Map();
  nextId = 1;
  clock = 0;
  observers = [];
  motionListeners = [];
  reduce = false;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    queue.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    queue.delete(id);
  });
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  stubMotion();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("what it renders", () => {
  it("renders the children with decorative layers that take no pointer and no reader", () => {
    const { card } = mount({ className: "mine" });
    expect(card.className).toContain("mine");
    expect(screen.getByRole("button", { name: "Inside" })).toBeDefined();
    const layers = card.querySelectorAll("[data-spotlight]");
    expect([...layers].map((layer) => layer.getAttribute("data-spotlight"))).toEqual([
      "light",
      "ring",
      "edge",
    ]);
    for (const layer of layers) expect(layer.getAttribute("aria-hidden")).toBe("true");
    expect(card.lastElementChild?.getAttribute("data-spotlight")).toBe("ring");
  });

  it("puts the light below the content and the ring and the edge light above it", () => {
    const { card } = mount();
    const [light, content, ring] = [...card.children];
    expect(light?.getAttribute("data-spotlight")).toBe("light");
    expect(content?.textContent).toBe("InsideHello");
    expect(ring?.querySelector("[data-spotlight=edge]")).not.toBeNull();
  });

  it("builds both lights from the falloff with their own radius variables", () => {
    // happy-dom's CSS parser drops a gradient this long, so the markup is read from the prerender.
    const html = renderToString(<SpotlightCard spotlightSize={100}>x</SpotlightCard>);
    expect(html).toContain("--sl-fill-r, 100px");
    expect(html).toContain("--sl-edge-r, 60px");
    expect(html).toContain("color-mix(in srgb");
  });

  it("passes the rest props and its own style through", () => {
    const { card } = mount({ id: "x", style: { margin: "3px" }, shadow: false });
    expect(card.id).toBe("x");
    expect(card.style.margin).toBe("3px");
  });

  it("prerenders without touching the window", () => {
    const html = renderToString(
      <SpotlightCard>
        <i>kid</i>
      </SpotlightCard>,
    );
    expect(html).toContain("<i>kid</i>");
    expect(html).toContain('aria-hidden="true"');
  });

  it("documents the defaults", () => {
    expect(SPOTLIGHT_DEFAULTS).toEqual({
      spotlightSize: 240,
      intensity: 0.15,
      borderGlow: 0.6,
      proximity: 80,
      smoothing: 0.3,
      softness: 0.7,
    });
  });
});

describe("the pointer", () => {
  it("does nothing until the pointer comes by, and then runs no frame while settled", () => {
    mount();
    expect(queue.size).toBe(0);
    move(10, 10);
    expect(queue.size).toBe(1);
    expect(settle()).toBe(1);
    expect(queue.size).toBe(0);
  });

  it("lights up at the pointer, at the intensity, then keeps still", () => {
    const { card } = mount();
    move(250, 120);
    const frames = settle(10);
    expect(prop(card, "--sl-x")).toBe("150px");
    expect(prop(card, "--sl-y")).toBe("20px");
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
    expect(prop(card, "--sl-edge-o")).toBe("0.6");
    expect(prop(card, "--sl-fill-r")).toBe("240px");
    expect(prop(card, "--sl-edge-r")).toBe("144px");
    expect(frames).toBeLessThan(15);
    expect(queue.size).toBe(0);
  });

  it("is lit from outside the box, only partly", () => {
    const { card } = mount();
    move(60, 150);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe(String(0.15 * 0.25));
    expect(prop(card, "--sl-x")).toBe("-40px");
  });

  it("fades out once the pointer leaves the page and does not slide in again", () => {
    const { card } = mount();
    move(250, 120);
    settle();
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerout", { relatedTarget: null }));
    });
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0");
    move(150, 180);
    flush();
    expect(prop(card, "--sl-x")).toBe("50px");
    expect(prop(card, "--sl-y")).toBe("80px");
  });

  it("ignores pointerout between two elements", () => {
    const { card } = mount();
    move(250, 120);
    settle();
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerout", { relatedTarget: document.body }));
    });
    expect(queue.size).toBe(0);
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
  });

  it("eases toward a moved pointer over several frames", () => {
    const { card } = mount({ smoothing: 0.5 });
    move(120, 120);
    settle();
    move(280, 120);
    flush(1000 / 60);
    expect(prop(card, "--sl-x")).toBe("100px");
    settle();
    expect(prop(card, "--sl-x")).toBe("180px");
  });

  it("follows exactly with smoothing 0", () => {
    const { card } = mount({ smoothing: 0 });
    move(120, 120);
    settle();
    move(280, 130);
    flush();
    expect(prop(card, "--sl-x")).toBe("180px");
    expect(prop(card, "--sl-y")).toBe("30px");
  });

  it("uses the latest props without rebinding", () => {
    const { card, rerender } = mount();
    move(250, 120);
    settle();
    rerender(
      <SpotlightCard data-testid="card" intensity={0.5} spotlightSize={100} borderGlow={0.2}>
        x
      </SpotlightCard>,
    );
    move(250, 121);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0.5");
    expect(prop(card, "--sl-edge-o")).toBe("0.2");
    expect(prop(card, "--sl-fill-r")).toBe("100px");
  });

  it("caps a long pause between two frames", () => {
    const { card } = mount({ smoothing: 0.5 });
    move(120, 120);
    flush(16);
    flush(16);
    settle();
    move(280, 120);
    flush(5000);
    // Not a jump through the whole easing: one 100 ms frame at most.
    expect(Number.parseFloat(prop(card, "--sl-x"))).toBeLessThan(180);
  });
});

const press = (target: EventTarget, init: PointerEventInit = {}) =>
  act(() => {
    target.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        clientX: 200,
        clientY: 150,
        isPrimary: true,
        button: 0,
        ...init,
      }),
    );
  });
const release = (type = "pointerup", init: PointerEventInit = {}) =>
  act(() => {
    window.dispatchEvent(new PointerEvent(type, { clientX: 200, clientY: 150, ...init }));
  });

const focusIn = (target: Element, related: Element | null = null) =>
  act(() => {
    target.dispatchEvent(new FocusEvent("focusin", { bubbles: true, relatedTarget: related }));
  });
const focusOut = (target: Element, related: Element | null = null) =>
  act(() => {
    target.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: related }));
  });

describe("pressing", () => {
  it("grows the light by 20% and brightens it by 70% while pressed, then relaxes", () => {
    const { card } = mount();
    move(200, 150);
    settle();
    press(card);
    settle();
    expect(prop(card, "--sl-fill-r")).toBe("288px");
    expect(prop(card, "--sl-fill-o")).toBe(String(0.255));
    expect(prop(card, "--sl-edge-o")).toBe("1");
    release();
    const frames = settle(10);
    expect(prop(card, "--sl-fill-r")).toBe("240px");
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
    expect(frames).toBeGreaterThanOrEqual(28);
    expect(frames).toBeLessThanOrEqual(30);
  });

  it("flares on a cancelled pointer too, and relaxes", () => {
    const { card } = mount();
    press(card);
    settle();
    expect(prop(card, "--sl-fill-r")).toBe("288px");
    release("pointercancel");
    settle();
    expect(prop(card, "--sl-fill-r")).toBe("240px");
  });

  it.each([
    ["a secondary button", { button: 2 }],
    ["a non-primary pointer", { isPrimary: false }],
  ])("does not flare for %s", (_, init) => {
    const { card } = mount();
    press(card, init);
    settle();
    expect(prop(card, "--sl-fill-r")).toBe("240px");
  });

  it("does not flare for a press elsewhere on the page", () => {
    const { card } = mount();
    press(document.body);
    settle();
    expect(prop(card, "--sl-fill-r")).toBe("240px");
    expect(Number.parseFloat(prop(card, "--sl-fill-o"))).toBeCloseTo(0.15);
  });

  it("does not flare for a press on a non-node target", () => {
    const { card } = mount();
    press(window);
    settle();
    expect(prop(card, "--sl-fill-r")).toBe("240px");
  });

  it("forgets a finger that lifts off the screen", () => {
    const { card } = mount();
    press(card, { pointerType: "touch" });
    settle();
    expect(prop(card, "--sl-fill-o")).toBe(String(0.255));
    release("pointerup", { pointerType: "touch" });
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0");
  });
});

describe("the keyboard", () => {
  it("centers the light on a focus-visible element at full presence, until focus leaves", () => {
    const { card } = mount();
    const button = screen.getByRole("button");
    boxOf(button, { left: 150, top: 120, width: 100, height: 40 });
    vi.spyOn(button, "matches").mockImplementation((selector) => selector === ":focus-visible");
    focusIn(button);
    settle();
    expect(prop(card, "--sl-x")).toBe("100px");
    expect(prop(card, "--sl-y")).toBe("40px");
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
    focusOut(button, document.body);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0");
  });

  it("stays while focus moves to another element of the card", () => {
    const { card } = mount();
    const button = screen.getByRole("button");
    const paragraph = screen.getByText("Hello");
    vi.spyOn(button, "matches").mockReturnValue(true);
    focusIn(button);
    settle();
    focusOut(button, paragraph);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
  });

  it("does not light a mouse-focused element", () => {
    const { card } = mount();
    const button = screen.getByRole("button");
    vi.spyOn(button, "matches").mockReturnValue(false);
    focusIn(button);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0");
  });

  it("does not light for a browser without :focus-visible", () => {
    const { card } = mount();
    const button = screen.getByRole("button");
    vi.spyOn(button, "matches").mockImplementation(() => {
      throw new SyntaxError("not a selector");
    });
    focusIn(button);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0");
  });

  it("ignores focus on a non-element target", () => {
    const { card } = mount();
    act(() => {
      card.dispatchEvent(new FocusEvent("focusin"));
      fireEvent.focusIn(card);
    });
    settle();
    expect(prop(card, "--sl-fill-o")).not.toBe("0.15");
  });
});

describe("reduced motion", () => {
  it("follows the pointer exactly and fades at once", () => {
    reduce = true;
    const { card } = mount({ smoothing: 0.9 });
    move(120, 120);
    flush();
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
    move(280, 130);
    flush();
    expect(prop(card, "--sl-x")).toBe("180px");
    expect(queue.size).toBe(0);
    act(() => {
      window.dispatchEvent(new PointerEvent("pointerout", { relatedTarget: null }));
    });
    flush();
    expect(prop(card, "--sl-fill-o")).toBe("0");
  });

  it("switches when the preference changes", () => {
    const { card } = mount({ smoothing: 0.9 });
    move(120, 120);
    settle();
    act(() => {
      for (const listener of motionListeners)
        listener(new MediaQueryListEvent("change", { matches: true }));
    });
    move(280, 130);
    flush();
    expect(prop(card, "--sl-x")).toBe("180px");
  });

  it("works where matchMedia is missing", () => {
    vi.stubGlobal("matchMedia", undefined);
    const { card } = mount();
    move(120, 120);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
  });
});

describe("off-screen and unmounting", () => {
  it("runs no frames while the card is off-screen, and resumes", () => {
    const { card } = mount();
    move(120, 120);
    intersect(false);
    expect(queue.size).toBe(0);
    move(130, 120);
    expect(queue.size).toBe(0);
    intersect(true);
    expect(queue.size).toBe(1);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
  });

  it("ignores an observer callback with no entries", () => {
    mount();
    for (const observer of observers) act(() => observer.callback([], observer));
    move(120, 120);
    expect(queue.size).toBe(1);
  });

  it("works where IntersectionObserver is missing", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const { card } = mount();
    move(120, 120);
    settle();
    expect(prop(card, "--sl-fill-o")).toBe("0.15");
  });

  it("removes every listener, observer and frame on unmount", () => {
    const addWindow = vi.spyOn(window, "addEventListener");
    const removeWindow = vi.spyOn(window, "removeEventListener");
    const { unmount } = mount();
    move(120, 120);
    expect(queue.size).toBe(1);
    const added = addWindow.mock.calls.map(([type]) => type).toSorted();
    unmount();
    expect(queue.size).toBe(0);
    expect(removeWindow.mock.calls.map(([type]) => type).toSorted()).toEqual(added);
    expect(observers.every((observer) => observer.disconnected)).toBe(true);
    expect(motionListeners).toEqual([]);
    move(130, 120);
    expect(queue.size).toBe(0);
  });

  it("wakes from scroll and resize without a pointer move", () => {
    mount();
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(queue.size).toBe(1);
    settle();
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(queue.size).toBe(1);
  });

  it("detaches by hand with the returned function", () => {
    const element = document.createElement("div");
    boxOf(element);
    const detach = attachSpotlight(element, () => ({
      size: 10,
      intensity: 1,
      borderGlow: 1,
      proximity: 10,
      smoothing: 0,
    }));
    move(150, 150);
    settle();
    expect(element.style.getPropertyValue("--sl-fill-o")).toBe("1");
    detach();
    move(160, 150);
    expect(queue.size).toBe(0);
  });
});
