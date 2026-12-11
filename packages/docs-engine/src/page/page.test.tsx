import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { headingsOf } from "../markdown/headings";
import { DocPage, shownHeadings, tocItems } from "./DocPage";
import { askAbout, assistantHref } from "../site/assistant";
import { LazyPageActions } from "./LazyPageActions";
import { PageActions } from "./PageActions";
import { Pager } from "./Pager";

// The parts of a page with the host's content passed in as props: no router, no site.

const MARKDOWN =
  "# Start\n\nText.\n\n## Install\n\nMore.\n\n### Linux\n\nLinux text.\n\n## Run\n\nRun it.\n";

const assistants = { claude: "https://claude.example/?q=1", chatgpt: "https://chat.example/?q=1" };

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("PageActions", () => {
  it("copies the Markdown and says so for two seconds", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<PageActions markdown="# Hi" viewHref="/hi.md" assistants={assistants} />);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.click(screen.getByRole("button", { name: "Copy page as Markdown" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith("# Hi");
    expect(screen.getByRole("button", { name: "Copied to clipboard" })).toBeDefined();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Copy page as Markdown" })).toBeDefined();
  });

  it("offers the file and the two assistants the host gave addresses for, in the page's language", async () => {
    render(
      <DocsEngineProvider locale="zh-CN">
        <PageActions markdown="x" viewHref="/zh/hi.md" assistants={assistants} />
      </DocsEngineProvider>,
    );
    expect(screen.getByRole("group", { name: "页面操作" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "询问 AI 或查看源码" }));
    const file = await screen.findByRole("link", { name: "查看本页 Markdown 源码" });
    expect(file.getAttribute("href")).toBe("/zh/hi.md");
    const claude = screen.getByRole("link", { name: "向 Claude 询问本页" });
    expect(claude.getAttribute("href")).toBe(assistants.claude);
    expect(claude.getAttribute("target")).toBe("_blank");
    expect(claude.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByRole("link", { name: "向 ChatGPT 询问本页" }).getAttribute("href")).toBe(
      assistants.chatgpt,
    );
    // Every item opens in a tab of its own, so the page stays and no router answers for a file.
    expect(file.getAttribute("target")).toBe("_blank");
    expect(file.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("closes the list after a link is followed, and leaves the click to the browser", async () => {
    render(<PageActions markdown="x" viewHref="/hi.md" assistants={assistants} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask AI or view source" }));
    const claude = await screen.findByRole("link", { name: "Ask Claude about this page" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    // What the page's own handlers made of the click: cancelled, the browser would not follow it.
    // The test then stops the click itself, so the test window does not fetch the address.
    let cancelledByPage: boolean | undefined;
    const observe = (event: Event) => {
      cancelledByPage = event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener("click", observe);
    fireEvent.click(claude);
    document.removeEventListener("click", observe);
    expect(cancelledByPage).toBe(false);
    // The list is still there while the click is being handled, and goes right after it.
    expect(screen.queryByRole("link", { name: "Ask Claude about this page" })).not.toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    vi.useRealTimers();
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Ask Claude about this page" })).toBeNull(),
    );
  });
});

describe("LazyPageActions", () => {
  it("copies the Markdown at once, before the menu's code has come", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<LazyPageActions markdown="# Op" assistants={assistants} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy page as Markdown" }));
    await screen.findByRole("button", { name: "Copied to clipboard" });
    expect(writeText).toHaveBeenCalledWith("# Op");
  });

  it("says what its button opens before the menu has loaded, and opens it on the first press", async () => {
    render(<LazyPageActions markdown="x" assistants={assistants} />);
    const button = screen.getByRole("button", { name: "Ask AI or view source" });
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    // In a test, React retries a part that waited for its code only for an update inside `act`.
    await act(async () => {
      fireEvent.click(button);
    });
    // The first press fetches the menu's code, which takes a moment the first time.
    const claude = await screen.findByRole(
      "link",
      { name: "Ask Claude about this page" },
      { timeout: 4000 },
    );
    expect(claude.getAttribute("href")).toBe(assistants.claude);
    expect(screen.getByRole("link", { name: /ChatGPT/ }).getAttribute("href")).toBe(
      assistants.chatgpt,
    );
    // Without a Markdown file, the menu offers none.
    expect(screen.queryByRole("link", { name: "View page as Markdown" })).toBeNull();
    // The popover has taken the button over: it says the menu is open.
    await waitFor(() => expect(button.getAttribute("aria-expanded")).toBe("true"));
  });

  it("offers the Markdown file when the page has one", async () => {
    render(<LazyPageActions markdown="x" viewHref="/hi.md" assistants={assistants} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ask AI or view source" }));
    });
    const file = await screen.findByRole(
      "link",
      { name: "View page as Markdown" },
      { timeout: 4000 },
    );
    expect(file.getAttribute("href")).toBe("/hi.md");
  });

  it("closes the menu after a link is followed, and leaves the click to the browser", async () => {
    render(<LazyPageActions markdown="x" assistants={assistants} />);
    const button = screen.getByRole("button", { name: "Ask AI or view source" });
    await act(async () => {
      fireEvent.click(button);
    });
    const claude = await screen.findByRole(
      "link",
      { name: "Ask Claude about this page" },
      { timeout: 4000 },
    );
    let cancelledByPage: boolean | undefined;
    const observe = (event: Event) => {
      cancelledByPage = event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener("click", observe);
    fireEvent.click(claude);
    document.removeEventListener("click", observe);
    expect(cancelledByPage).toBe(false);
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Ask Claude about this page" })).toBeNull(),
    );
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("assistantHref", () => {
  it.each([
    [
      "claude",
      "https://claude.ai/new?q=Read+https%3A%2F%2Fx.example%2Fp+so+I+can+ask+questions+about+it.",
    ],
    [
      "chatgpt",
      "https://chatgpt.com/?prompt=Read+https%3A%2F%2Fx.example%2Fp+so+I+can+ask+questions+about+it.&hints=search",
    ],
  ] as const)("asks %s to read a page at its address", (assistant, href) => {
    expect(assistantHref(assistant, askAbout("https://x.example/p"))).toBe(href);
  });
});

describe("Pager", () => {
  it("is one card to each neighbour, which names the direction, and a gap for a missing one", () => {
    render(
      <Pager
        previous={{ label: "Before", href: "/before" }}
        next={{ label: "After", href: "/after" }}
      />,
    );
    expect(screen.getByRole("link", { name: "Previous: Before" }).getAttribute("href")).toBe(
      "/before",
    );
    expect(screen.getByRole("link", { name: "Next: After" }).getAttribute("href")).toBe("/after");
    cleanup();
    render(
      <DocsEngineProvider locale="zh-CN">
        <Pager previous={undefined} next={{ label: "后", href: "/zh/after" }} />
      </DocsEngineProvider>,
    );
    expect(screen.queryByText("上一页")).toBeNull();
    expect(screen.getByRole("link", { name: "下一页：后" })).toBeDefined();
  });
});

const page = (props: Partial<Parameters<typeof DocPage>[0]> = {}) => (
  <DocPage
    markdown={MARKDOWN}
    resolveLinks={(text) => text}
    trailLabel="You are here"
    crumbs={[{ label: "Docs", href: "/docs" }, { label: "Basics" }, { label: "Start" }]}
    {...props}
  />
);

describe("DocPage", () => {
  it("shows the trail the host gave, with the last step as the page and a step with no address as a name", () => {
    render(page());
    const trail = screen.getByRole("navigation", { name: "You are here" });
    const items = within(trail).getAllByRole("listitem");
    expect(items.map((item) => item.textContent?.replace(/^\//, ""))).toEqual([
      "Docs",
      "Basics",
      "Start",
    ]);
    expect(within(trail).getByRole("link", { name: "Docs" }).getAttribute("href")).toBe("/docs");
    expect(within(trail).queryByRole("link", { name: "Basics" })).toBeNull();
    expect(within(trail).getByText("Start").closest("[aria-current]")).not.toBeNull();
  });

  it("renders the Markdown, and resolves the links of an example inside it with the host's resolver", async () => {
    const markdown = `${MARKDOWN}\n\`\`\`md example\n[Go](go.md)\n\`\`\`\n`;
    render(page({ markdown, resolveLinks: (text) => text.replace("go.md", "/docs/go") }));
    expect(screen.getByRole("heading", { level: 1, name: /Start/ })).toBeDefined();
    expect(screen.getByRole("heading", { level: 2, name: /Install/ })).toBeDefined();
    expect((await screen.findByRole("link", { name: "Go" })).getAttribute("href")).toBe("/docs/go");
  });

  it("draws the body the host gives in place of the Markdown, and keeps the contents of the Markdown", () => {
    render(page({ body: <p>Drawn by the host.</p> }));
    expect(screen.getByText("Drawn by the host.")).toBeDefined();
    expect(screen.queryByRole("heading", { level: 2, name: /Install/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sections on this page" }));
    expect(screen.getAllByRole("link", { name: "Install" }).length).toBeGreaterThan(0);
  });

  it("folds its table of contents into a button that opens a list of links to the headings", () => {
    render(page());
    expect(screen.getAllByText("Sections on this page")).toHaveLength(2);
    const bar = screen.getByRole("button", { name: "Sections on this page" });
    expect(bar.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(bar);
    const list = document.getElementById(bar.getAttribute("aria-controls") ?? "");
    if (list === null) throw new Error("the button controls nothing");
    expect(
      within(list)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(expect.arrayContaining(["Install", "Run"]));
  });

  it("draws the rail beside the page with what the host's drawing asks for", () => {
    const renderRail = vi.fn<NonNullable<Parameters<typeof DocPage>[0]["renderRail"]>>(() => (
      <p>rail</p>
    ));
    render(page({ renderRail }));
    expect(screen.getByText("rail")).toBeDefined();
    const rail = renderRail.mock.calls[0]?.[0];
    expect(rail?.offset).toBe(80);
    expect(rail?.label).toBe("Sections on this page");
    expect(rail?.items.map((item) => item.level)).toEqual([1, 2, 3, 2]);
  });

  it("has a plain list of links in the rail when the host draws none", () => {
    render(page());
    const lists = screen.getAllByRole("navigation", {
      name: "Sections on this page",
      hidden: true,
    });
    expect(lists.length).toBeGreaterThan(0);
  });

  it("puts the host's buttons and links in, and the date in the language of the page", () => {
    render(
      <DocsEngineProvider locale="zh-CN">
        {page({
          actions: <button type="button">Do</button>,
          links: [
            { label: "Edit", href: "https://example.com/edit", icon: <i data-testid="icon" /> },
            { label: "Report", href: "https://example.com/report", icon: null },
          ],
          updated: "2026-12-07T10:00:00+08:00",
          previous: { label: "Before", href: "/before" },
          next: { label: "After", href: "/after" },
        })}
      </DocsEngineProvider>,
    );
    expect(screen.getByRole("button", { name: "Do" })).toBeDefined();
    const edit = screen.getByRole("link", { name: "Edit" });
    expect(edit.getAttribute("href")).toBe("https://example.com/edit");
    expect(edit.getAttribute("target")).toBe("_blank");
    expect(edit.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByTestId("icon")).toBeDefined();
    expect(screen.getByText("最后更新于 2026年12月7日")).toBeDefined();
    expect(screen.getByRole("link", { name: "上一页：Before" })).toBeDefined();
  });

  it("says nothing of a date it was not given", async () => {
    render(page());
    await waitFor(() => expect(screen.queryByText(/Last updated/)).toBeNull());
  });
});

describe("shownHeadings", () => {
  it.each([
    ["## **Bold** and _soft_", "Bold and soft"],
    ["## A \\# sign", "A # sign"],
    ["## Fish &amp; chips", "Fish & chips"],
    ["## See [the guide](/docs) now", "See the guide now"],
    ["## The `code` word", "The code word"],
    ["## Closed ##", "Closed"],
    ["## Chosen **anchor** [#mine] [!toc]", "Chosen anchor"],
  ])("lists %j as the plain text a reader sees", (line, label) => {
    const [heading] = shownHeadings(`# Page\n\n${line}`).slice(1);
    expect(heading?.text).toBe(label);
    expect(heading?.id).toBe(headingsOf(`# Page\n\n${line}`)[1]?.id);
  });

  it("shows the plain text in the outline beside the page", () => {
    render(
      <DocsEngineProvider locale="en">
        <DocPage
          markdown={"# Page\n\n## **Bold** &amp; `code`\n\nText."}
          resolveLinks={(text) => text}
          crumbs={[]}
          trailLabel="Trail"
        />
      </DocsEngineProvider>,
    );
    const outline = screen
      .getAllByRole("navigation")
      .find((nav) => nav.textContent?.includes("Bold"));
    expect(outline?.textContent).toContain("Bold & code");
    expect(outline?.textContent).not.toContain("**");
  });
});

describe("tocItems", () => {
  it("lists every heading but those marked [!toc], with [toc] ones in it", () => {
    expect(
      tocItems([
        { level: 2, text: "Shown", id: "shown", line: 0 },
        { level: 2, text: "Hidden", id: "hidden", line: 2, toc: "hidden" },
        { level: 3, text: "Only here", id: "only-here", line: 4, toc: "only" },
      ]),
    ).toEqual([
      { id: "shown", label: "Shown", level: 2 },
      { id: "only-here", label: "Only here", level: 3 },
    ]);
  });
});
