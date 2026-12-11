import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTabChoice } from "./tabStore";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const refuse = (name: string) => () => {
  throw new DOMException("refused", name);
};

const VALUES = ["macOS", "Windows", "Linux"] as const;

/** Two sets of tabs in one group, showing their choice, with a way to choose in the first. */
const Pair = ({ group }: { group: string }) => {
  const [first, select] = useTabChoice(group, VALUES);
  const [second] = useTabChoice(group, VALUES);
  return (
    <>
      <output aria-label="first">{first}</output>
      <output aria-label="second">{second}</output>
      <button type="button" onClick={() => select("Linux")}>
        Choose Linux
      </button>
    </>
  );
};

/** A set of tabs with no tab. */
const Empty = () => <output aria-label="none">{useTabChoice("empty", [])[0]}</output>;

const choose = () => act(() => screen.getByRole("button").click());
const shown = (name: string) => screen.getByLabelText(name).textContent;

describe("the choice of a group of tabs", () => {
  it("is kept in the browser and shown by every set of the group", () => {
    render(<Pair group="kept" />);
    expect(shown("first")).toBe("macOS");
    choose();
    expect(shown("first")).toBe("Linux");
    expect(shown("second")).toBe("Linux");
    expect(localStorage.getItem("davloom.tabs.kept")).toBe("Linux");
  });

  it("lasts as long as the page when the browser reads but cannot write", () => {
    const getItem = vi.fn(() => null);
    vi.stubGlobal("localStorage", { getItem, setItem: refuse("QuotaExceededError") });
    render(<Pair group="full" />);
    choose();
    expect(shown("first")).toBe("Linux");
    expect(shown("second")).toBe("Linux");
    expect(getItem).toHaveBeenCalledWith("davloom.tabs.full");
  });

  it("lasts as long as the page when the browser's storage is off", () => {
    vi.stubGlobal("localStorage", {
      getItem: refuse("SecurityError"),
      setItem: refuse("SecurityError"),
    });
    render(<Pair group="off" />);
    expect(shown("first")).toBe("macOS");
    choose();
    expect(shown("first")).toBe("Linux");
    expect(shown("second")).toBe("Linux");
  });

  it("follows a choice made in another window of the same site", () => {
    render(<Pair group="other" />);
    act(() => {
      localStorage.setItem("davloom.tabs.other", "Windows");
      window.dispatchEvent(new StorageEvent("storage", { key: "davloom.tabs.other" }));
    });
    expect(shown("first")).toBe("Windows");
    // A change of another site's key, or a clear of the whole storage, is not a choice of tabs.
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "elsewhere" }));
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(shown("first")).toBe("Windows");
  });

  it("is the first tab in a page drawn on the server, which knows no choice", () => {
    localStorage.setItem("davloom.tabs.server", "Linux");
    expect(renderToStaticMarkup(<Pair group="server" />)).toContain(">macOS</output>");
  });

  it("is no tab at all in a group with none", () => {
    render(<Empty />);
    expect(shown("none")).toBe("");
  });

  it("falls back to the first tab for a choice that is not one of them", () => {
    localStorage.setItem("davloom.tabs.unknown", "BeOS");
    render(<Pair group="unknown" />);
    expect(shown("first")).toBe("macOS");
  });
});
