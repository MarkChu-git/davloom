/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { DocPage } from "./DocPage";
import { DocsNotFound, type DocsNotFoundSuggestion } from "./NotFound";
import { Pager } from "./Pager";
import { DocsUntranslatedNotice } from "./UntranslatedNotice";

// The options of a page that Fumadocs' `DocsPage` has: the table of contents beside it and above
// it, a page that fills its room, the width of the layout, a note above the text and the line under
// the pager's labels; and the page of an address the site has no page for.

const MARKDOWN = "# Start\n\nText.\n\n## Install\n\nMore.\n\n## Run\n\nRun it.\n";

const page = (props: Partial<Parameters<typeof DocPage>[0]> = {}) => (
  <DocPage
    markdown={MARKDOWN}
    resolveLinks={(text) => text}
    trailLabel="You are here"
    crumbs={[{ label: "Docs", href: "/docs" }, { label: "Start" }]}
    {...props}
  />
);

const FOLD = { name: "Sections on this page" } as const;

afterEach(() => {
  cleanup();
});

describe("the table of contents of a page", () => {
  it("is beside the page and above it by default, with the host's header and footer in the rail", () => {
    render(
      page({ tableOfContent: { header: <p>Above the list</p>, footer: <p>Below the list</p> } }),
    );
    expect(screen.getByRole("button", FOLD)).toBeTruthy();
    expect(screen.getAllByText("Sections on this page")).toHaveLength(2);
    expect(screen.getByText("Above the list")).toBeTruthy();
    expect(screen.getByText("Below the list")).toBeTruthy();
  });

  it("can leave the rail out, and the list above the text out", () => {
    render(page({ tableOfContent: { enabled: false, header: <p>Above the list</p> } }));
    expect(screen.queryByText("Above the list")).toBeNull();
    expect(screen.getAllByText("Sections on this page")).toHaveLength(1);
    cleanup();
    render(page({ tableOfContentPopover: { enabled: false } }));
    expect(screen.queryByRole("button", FOLD)).toBeNull();
    expect(screen.getAllByText("Sections on this page")).toHaveLength(1);
  });

  it("says a page has no sections, and folds nothing above a page that has none", () => {
    render(page({ markdown: "# Alone\n\nOnly text.\n" }));
    expect(screen.getByText("This page has no sections.")).toBeTruthy();
    expect(screen.queryByRole("button", FOLD)).toBeNull();
    cleanup();
    render(
      <DocsEngineProvider locale="zh-CN">
        {page({ markdown: "# 独自\n\n只有正文。\n" })}
      </DocsEngineProvider>,
    );
    expect(screen.getByText("本页没有分节。")).toBeTruthy();
  });

  it("folds above the text of a page that fills its room, which has no rail", () => {
    render(page({ full: true, tableOfContent: { header: <p>Above the list</p> } }));
    expect(screen.getByRole("button", FOLD)).toBeTruthy();
    expect(screen.queryByText("Above the list")).toBeNull();
    expect(screen.getAllByText("Sections on this page")).toHaveLength(1);
  });
});

describe("the frame of a page", () => {
  it("has no trail when the host gives no steps, and keeps its buttons", () => {
    render(page({ crumbs: [], actions: <button type="button">Copy</button> }));
    expect(screen.queryByRole("navigation", { name: "You are here" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
  });

  it("grows only as wide as the host says", () => {
    const { container } = render(page());
    const plain = container.firstElementChild?.className;
    cleanup();
    const wide = render(page({ layoutWidth: "90rem" }));
    const element = wide.container.firstElementChild;
    expect(element?.className).not.toBe(plain);
    expect(element?.getAttribute("style") ?? "").toContain("90rem");
  });

  it("puts the host's note above the text", () => {
    render(page({ notice: <p>A note</p> }));
    const note = screen.getByText("A note");
    const heading = screen.getByRole("heading", { level: 1, name: /Start/ });
    expect(note.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("the note on a page that is not translated", () => {
  it.each([
    ["en", "This page has not been translated into 简体中文 yet, so it is shown in English."],
    ["zh-CN", "本页还没有简体中文版本，下面显示的是English原文。"],
  ])("says so in %s", (locale, words) => {
    render(
      <DocsEngineProvider locale={locale}>
        <DocsUntranslatedNotice language="简体中文" fallback="English" />
      </DocsEngineProvider>,
    );
    expect(screen.getByText(words)).toBeTruthy();
  });
});

describe("the cards to the pages before and after", () => {
  it("carry a line under the label when the host gives one", () => {
    render(
      <Pager
        previous={{ label: "Before", href: "/before", description: "What comes first." }}
        next={{ label: "After", href: "/after" }}
      />,
    );
    expect(screen.getByRole("link", { name: "Previous: Before" })).toBeTruthy();
    // The card's link covers the card; the line is in the card, under the label.
    const line = screen.getByText("What comes first.");
    const label = screen.getByText("Before");
    expect(label.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/\./)).toEqual([line]);
  });
});

describe("the page of an address with no page", () => {
  const LINKS = [
    { label: "Back to the home page", href: "/" },
    { label: "Documentation", href: "/docs" },
  ];
  const DOCKER: DocsNotFoundSuggestion = {
    label: "Docker",
    href: "/docs/deployment/docker",
    description: "Run it with Docker.",
  };

  beforeEach(() => {
    window.history.replaceState(null, "", "/docs/dockr");
  });

  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("says what happened and offers the ways out, the first as the main one", () => {
    render(<DocsNotFound links={LINKS} />);
    expect(screen.getByText("404")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeTruthy();
    expect(screen.getByText(/may have been removed or renamed/)).toBeTruthy();
    const home = screen.getByRole("link", { name: "Back to the home page" });
    const docs = screen.getByRole("link", { name: "Documentation" });
    expect(home.getAttribute("href")).toBe("/");
    expect(docs.getAttribute("href")).toBe("/docs");
    expect(home.className).not.toBe(docs.className);
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  it("takes the host's words, and is in Chinese on a Chinese page", () => {
    render(<DocsNotFound title="Lost" body="Nothing here." links={[]} />);
    expect(screen.getByRole("heading", { level: 1, name: "Lost" })).toBeTruthy();
    expect(screen.getByText("Nothing here.")).toBeTruthy();
    cleanup();
    render(
      <DocsEngineProvider locale="zh-CN">
        <DocsNotFound links={[]} />
      </DocsEngineProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "找不到这个页面" })).toBeTruthy();
  });

  it("lists the pages the address may have meant, asked with the address", async () => {
    const suggest = vi.fn(() => [DOCKER, { label: "Install", href: "/docs/install" }]);
    render(<DocsNotFound links={LINKS} suggest={suggest} />);
    expect(
      await screen.findByRole("heading", { level: 2, name: "Pages with a similar address" }),
    ).toBeTruthy();
    expect(suggest).toHaveBeenCalledWith("/docs/dockr");
    expect(screen.getByRole("link", { name: "Docker" }).getAttribute("href")).toBe(
      "/docs/deployment/docker",
    );
    expect(screen.getByText("Run it with Docker.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Install" })).toBeTruthy();
  });

  it("takes pages a host loads later, and lists nothing when it finds none", async () => {
    const { unmount } = render(
      <DocsNotFound links={LINKS} suggest={() => Promise.resolve([DOCKER])} />,
    );
    expect(await screen.findByRole("link", { name: "Docker" })).toBeTruthy();
    unmount();
    render(<DocsNotFound links={LINKS} suggest={() => []} />);
    await act(async () => undefined);
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  it("stays as it is when the pages cannot be loaded", async () => {
    const failing = vi.fn(() => Promise.reject(new Error("Failed to fetch")));
    render(<DocsNotFound links={LINKS} suggest={failing} />);
    await waitFor(() => expect(failing).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeTruthy();
  });

  it("drops pages that arrive after it is gone", async () => {
    let resolve: (found: readonly DocsNotFoundSuggestion[]) => void = () => undefined;
    const later = new Promise<readonly DocsNotFoundSuggestion[]>((done) => {
      resolve = done;
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { unmount } = render(<DocsNotFound links={LINKS} suggest={() => later} />);
    unmount();
    await act(async () => {
      resolve([DOCKER]);
      await later;
    });
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});
