/* oxlint-disable unicorn/consistent-function-scoping -- the helpers of a test sit beside the cases that use them */
import { LinkProvider } from "@astryxdesign/core/Link";
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Book, Rss } from "lucide-react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { createAppearance } from "./appearance";
import { DocsLink } from "./DocsLink";
import {
  DocsShell,
  matchesCombination,
  type DocsSearchOptions,
  type DocsShellThemeSwitch,
} from "./DocsShell";
import { DocsChromeProvider, type DocsChromeHost } from "./host";
import type { DocsNavEntry, DocsNavigation, DocsTopLink } from "./nav";
import { ThemeSwitch } from "./ThemeSwitch";

// The options of the frame that Fumadocs' docs layout has: the top bar's links, its search and its
// color mode control, and a sidebar with folders, separators, links to other sites, a banner and a
// footer. A host made of plain values, as in chrome.test.tsx.

const makeHost = (overrides: Partial<DocsChromeHost> = {}): DocsChromeHost => ({
  pathname: "/guide/start",
  navigate: vi.fn(),
  replaceUrl: vi.fn(),
  languages: [{ locale: "en", name: "English", href: "/guide/start" }],
  rememberLanguage: vi.fn(),
  search: { load: vi.fn(() => Promise.resolve(() => [])) },
  appearance: createAppearance("docs-layout-test"),
  ...overrides,
});

const inHost = (ui: ReactNode, host: DocsChromeHost = makeHost(), locale = "en") => (
  <DocsEngineProvider locale={locale}>
    <DocsChromeProvider host={host}>
      <LinkProvider component={DocsLink}>{ui}</LinkProvider>
    </DocsChromeProvider>
  </DocsEngineProvider>
);

const shell = ({
  links = [],
  navigation,
  navChildren,
  search,
  themeSwitch,
}: {
  links?: readonly DocsTopLink[];
  navigation?: DocsNavigation;
  navChildren?: ReactNode;
  search?: DocsSearchOptions;
  themeSwitch?: DocsShellThemeSwitch;
}) => (
  <DocsShell
    brand={{ name: "Acme", href: "/", logo: null }}
    links={links}
    navigation={navigation}
    navChildren={navChildren}
    search={search}
    themeSwitch={themeSwitch}
  >
    <p>page</p>
  </DocsShell>
);

/** The links of the top bar itself, not the same ones in a phone's menu. */
const barLinks = () =>
  within(screen.getByRole("navigation", { name: "Acme" }))
    .queryAllByRole("link", { hidden: true })
    .filter((link) => link.classList.contains("astryx-top-nav-item"));

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-theme");
});

describe("the links of the top bar", () => {
  const LINKS: readonly DocsTopLink[] = [
    { label: "Guide", href: "/guide", active: "nested-url" },
    { label: "Blog", href: "/blog", icon: Rss, on: "nav" },
    { label: "Status", href: "https://status.example.com", on: "menu" },
    { label: "Source", href: "https://git.example/acme" },
  ];

  it("mark the section from the address, carry icons and open other sites in a new tab", () => {
    render(inHost(shell({ links: LINKS })));
    const bar = barLinks();
    expect(bar.map((link) => link.textContent)).toEqual(["Guide", "Blog", "Source"]);
    const [guide, blog, source] = bar;
    if (guide === undefined || source === undefined) throw new Error("the bar lost a link");
    expect(guide?.getAttribute("aria-current")).toBe("page");
    expect(blog?.hasAttribute("aria-current")).toBe(false);
    expect(blog?.querySelector("svg")).not.toBeNull();
    expect(source?.getAttribute("target")).toBe("_blank");
    expect(source?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(within(source).getByRole("img", { name: "opens in a new tab" })).toBeTruthy();
    expect(guide?.hasAttribute("target")).toBe(false);
    expect(within(guide).queryByRole("img")).toBeNull();
  });

  it("show in a phone's menu unless they are for the bar alone", async () => {
    const user = userEvent.setup();
    render(inHost(shell({ links: LINKS })));
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = await screen.findByRole("navigation", { name: "Main pages" });
    const names = within(menu)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(names).toEqual(["Guide", "Status", "Source"]);
    const status = within(menu).getByRole("link", { name: "Status opens in a new tab" });
    expect(status.getAttribute("target")).toBe("_blank");
  });

  it("are followed by the host's own part of the bar", () => {
    render(inHost(shell({ navChildren: <output>v2.1</output> })));
    expect(within(screen.getByRole("navigation", { name: "Acme" })).getByText("v2.1")).toBeTruthy();
  });
});

describe("the search of the top bar", () => {
  it("can be turned off: no button, and no key opens it", () => {
    render(inHost(shell({ search: { enabled: false } })));
    expect(screen.queryByRole("button", { name: "Search docs" })).toBeNull();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    fireEvent.keyDown(window, { key: "/" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens on the keys the host names, in place of the default ones", async () => {
    render(inHost(shell({ search: { hotKey: [(event) => event.altKey, "s"] } })));
    fireEvent.keyDown(window, { key: "/" });
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    fireEvent.keyDown(window, { key: "s" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "S", altKey: true });
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("asks for its code again on the next search after a load failed", async () => {
    const load = vi
      .fn<() => Promise<(query: string) => never[]>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(() => []);
    render(inHost(shell({}), makeHost({ search: { load } })));
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("starts its list of pages before its field can be typed in, so words typed at once stay", async () => {
    const find = vi.fn((_query: string) => []);
    const host = makeHost({ search: { load: () => Promise.resolve(find) } });
    // What the palette had asked for when its field first appeared: a field shown before then
    // takes words that the list of every page, arriving later, would overwrite.
    const askedWhenShown: string[][] = [];
    const observer = new MutationObserver(() => {
      if (askedWhenShown.length === 0 && document.querySelector('[role="combobox"]') !== null) {
        askedWhenShown.push(find.mock.calls.map(([query]) => query));
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    render(inHost(shell({}), host));
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await screen.findByRole("combobox");
    observer.disconnect();
    expect(askedWhenShown).toEqual([[""]]);
  });

  it.each([
    ["an input", <input key="field" aria-label="field" />],
    ["a text area", <textarea key="field" aria-label="field" />],
    ["a select", <select key="field" aria-label="field" />],
    [
      "editable text",
      <p key="field" aria-label="field" contentEditable suppressContentEditableWarning />,
    ],
  ])(
    "leaves a key the host names with no Ctrl or ⌘ to the reader writing in %s",
    async (_, field) => {
      render(
        inHost(
          <>
            {shell({ search: { hotKey: ["/"] } })}
            {field}
          </>,
        ),
      );
      const typed = createEvent.keyDown(screen.getByLabelText("field"), { key: "/" });
      fireEvent(screen.getByLabelText("field"), typed);
      expect(typed.defaultPrevented).toBe(false);
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.keyDown(document.body, { key: "/" });
      expect(await screen.findByRole("dialog")).toBeTruthy();
    },
  );

  it("still opens from a field on a key the host names with Ctrl or ⌘ held", async () => {
    render(
      inHost(
        <>
          {shell({ search: { hotKey: [(event) => event.ctrlKey || event.metaKey, "j"] } })}
          <input aria-label="field" />
        </>,
      ),
    );
    fireEvent.keyDown(screen.getByLabelText("field"), { key: "j" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(screen.getByLabelText("field"), { key: "j", metaKey: true });
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it.each([
    [["k"], { key: "k" }, true],
    [["K"], { key: "k" }, true],
    [["k"], { key: "j" }, false],
    [[], { key: "k" }, false],
  ] as const)("matches %j for %j: %s", (combination, init, matches) => {
    expect(matchesCombination(combination, new KeyboardEvent("keydown", init))).toBe(matches);
  });
});

describe("the color mode control of the top bar", () => {
  it("can be turned off", () => {
    render(inHost(shell({ themeSwitch: { enabled: false } })));
    expect(screen.queryByRole("button", { name: "Switch between light and dark mode" })).toBeNull();
  });

  it("can be the host's own control", () => {
    render(inHost(shell({ themeSwitch: { component: <button type="button">Colors</button> } })));
    expect(screen.getByRole("button", { name: "Colors" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Switch between light and dark mode" })).toBeNull();
  });

  it("flips light and dark on its key, but not while the reader types", () => {
    const setMode = vi.fn();
    const appearance = {
      subscribe: () => () => undefined,
      getMode: () => "dark" as const,
      setMode,
    };
    render(
      inHost(
        <>
          {shell({ themeSwitch: { hotKey: "d" } })}
          <input aria-label="field" />
        </>,
        makeHost({ appearance }),
      ),
    );
    fireEvent.keyDown(screen.getByLabelText("field"), { key: "d" });
    fireEvent.keyDown(window, { key: "d", ctrlKey: true });
    expect(setMode).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "d" });
    expect(setMode).toHaveBeenCalledExactlyOnceWith("light");
  });

  it("flips from the device's mode while none is chosen", () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query): MediaQueryList => ({
      matches: query === "(prefers-color-scheme: dark)",
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }));
    const setMode = vi.fn();
    const appearance = {
      subscribe: () => () => undefined,
      getMode: () => "system" as const,
      setMode,
    };
    render(
      inHost(shell({ themeSwitch: { hotKey: "d", enabled: false } }), makeHost({ appearance })),
    );
    fireEvent.keyDown(window, { key: "d" });
    expect(setMode).toHaveBeenCalledExactlyOnceWith("light");
  });

  it("listens for no key unless told to", () => {
    const setMode = vi.fn();
    const appearance = {
      subscribe: () => () => undefined,
      getMode: () => "dark" as const,
      setMode,
    };
    render(inHost(shell({ themeSwitch: { hotKey: false } }), makeHost({ appearance })));
    fireEvent.keyDown(window, { key: "d" });
    expect(setMode).not.toHaveBeenCalled();
  });
});

describe("the color mode control a host places", () => {
  it("is one button that flips light and dark by default", async () => {
    const user = userEvent.setup();
    const appearance = createAppearance("docs-layout-switch");
    render(inHost(<ThemeSwitch />, makeHost({ appearance })));
    await user.click(screen.getByRole("button", { name: "Switch between light and dark mode" }));
    expect(["light", "dark"]).toContain(appearance.getMode());
  });

  it("offers light, dark and the device's own mode, with the chosen one pressed", async () => {
    const user = userEvent.setup();
    const appearance = createAppearance("docs-layout-three");
    render(inHost(<ThemeSwitch mode="light-dark-system" />, makeHost({ appearance })));
    const group = screen.getByRole("group", { name: "Color mode" });
    const pressed = () =>
      within(group)
        .getAllByRole("button")
        .filter((button) => button.getAttribute("aria-pressed") === "true")
        .map((button) => button.getAttribute("aria-label"));
    expect(pressed()).toEqual(["Same as device"]);
    await user.click(within(group).getByRole("button", { name: "Dark" }));
    expect(appearance.getMode()).toBe("dark");
    expect(localStorage.getItem("docs-layout-three")).toBe("dark");
    expect(pressed()).toEqual(["Dark"]);
    // Pressing the chosen one again keeps it.
    await user.click(within(group).getByRole("button", { name: "Dark" }));
    expect(appearance.getMode()).toBe("dark");
    await user.click(within(group).getByRole("button", { name: "Light" }));
    expect(appearance.getMode()).toBe("light");
    await user.click(within(group).getByRole("button", { name: "Same as device" }));
    expect(appearance.getMode()).toBe("system");
    expect(localStorage.getItem("docs-layout-three")).toBeNull();
  });

  it("is in Chinese on a Chinese page", () => {
    render(inHost(<ThemeSwitch mode="light-dark-system" />, makeHost(), "zh-CN"));
    const group = screen.getByRole("group", { name: "配色模式" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["浅色", "深色", "跟随设备"]);
  });

  it("can be a key alone, with no button", () => {
    const setMode = vi.fn();
    const appearance = {
      subscribe: () => () => undefined,
      getMode: () => "light" as const,
      setMode,
    };
    render(inHost(<ThemeSwitch enabled={false} hotKey="t" />, makeHost({ appearance })));
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.keyDown(window, { key: "t" });
    expect(setMode).toHaveBeenCalledExactlyOnceWith("dark");
  });
});

describe("the sidebar's folders, separators and links", () => {
  const ENTRIES: readonly DocsNavEntry[] = [
    { label: "Overview", href: "/guide", isCurrent: false, icon: Book },
    {
      folder: "Writing",
      href: "/guide/writing",
      items: [
        { label: "Code", href: "/guide/writing/code", isCurrent: false },
        {
          folder: "Deeper",
          items: [{ label: "Deep page", href: "/guide/writing/deep", isCurrent: false }],
          defaultOpen: false,
        },
      ],
      defaultOpen: false,
    },
    {
      folder: "Always",
      collapsible: false,
      items: [{ label: "Kept", href: "/kept", isCurrent: false }],
      defaultOpen: true,
    },
    { separator: "Maintainers" },
    { label: "Release", href: "/guide/release", isCurrent: true },
    { label: "Source", href: "https://git.example/acme", isCurrent: false, external: true },
    {
      title: "Reference",
      items: [{ separator: "Inside" }, { label: "Ops", href: "/ops", isCurrent: false }],
    },
  ];
  const navigation = (entries = ENTRIES): DocsNavigation => ({
    label: "Guide pages",
    entries,
    banner: <p>Banner of the sidebar</p>,
    footer: <p>Footer of the sidebar</p>,
  });
  const side = () => screen.getByRole("navigation", { name: "Guide pages" });
  const shown = () =>
    within(side())
      .queryAllByRole("link")
      .filter((link) => link.closest("[inert]") === null)
      .map((link) => link.textContent);

  it("draw folders closed or open as told, separators as titles, and other sites in a new tab", () => {
    render(inHost(shell({ navigation: navigation() })));
    expect(shown()).toEqual(["Overview", "Writing", "Kept", "Release", "Source", "Ops"]);
    expect(within(side()).getByText("Maintainers")).toBeTruthy();
    expect(within(side()).getByText("Inside")).toBeTruthy();
    const source = within(side()).getByRole("link", { name: "Source opens in a new tab" });
    expect(source.getAttribute("target")).toBe("_blank");
    expect(source.getAttribute("rel")).toBe("noopener noreferrer");
    expect(within(side()).getByRole("link", { name: "Release" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(
      within(side()).getByRole("link", { name: "Overview" }).querySelector("svg"),
    ).not.toBeNull();
    expect(within(side()).getByText("Banner of the sidebar")).toBeTruthy();
    expect(within(side()).getByText("Footer of the sidebar")).toBeTruthy();
  });

  it("open and close a folder from its button, which a folder that cannot fold has not", async () => {
    const user = userEvent.setup();
    render(inHost(shell({ navigation: navigation() })));
    // One folder is closed; the one that cannot fold has no button.
    await user.click(within(side()).getByRole("button", { expanded: false }));
    expect(shown()).toContain("Code");
    // The folder inside has no page of its own: its title is only a button, and it stays closed.
    expect(within(side()).getByRole("button", { name: "Deeper", expanded: false })).toBeTruthy();
    expect(shown()).not.toContain("Deep page");
    await user.click(within(side()).getByRole("button", { expanded: true }));
    expect(shown()).not.toContain("Code");
  });

  it("draw entries that share a title or an address each once, and keep a folder open as entries come after it", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const user = userEvent.setup();
    const twins = (extra: readonly DocsNavEntry[]): DocsNavEntry[] => [
      { label: "Code", href: "/code", isCurrent: false },
      { label: "Code again", href: "/code", isCurrent: false },
      ...extra,
      {
        folder: "Twin",
        items: [{ label: "First twin", href: "/a", isCurrent: false }],
        defaultOpen: false,
      },
      {
        folder: "Twin",
        items: [{ label: "Second twin", href: "/b", isCurrent: false }],
        defaultOpen: false,
      },
      { separator: "Same" },
      { label: "Under one", href: "/c", isCurrent: false },
      { separator: "Same" },
      { label: "Under two", href: "/d", isCurrent: false },
      { title: "Twice", items: [{ label: "In one", href: "/e", isCurrent: false }] },
      { title: "Twice", items: [{ label: "In two", href: "/f", isCurrent: false }] },
    ];
    const { rerender } = render(inHost(shell({ navigation: navigation(twins([])) })));
    expect(shown()).toEqual(["Code", "Code again", "Under one", "Under two", "In one", "In two"]);
    const [, second] = within(side()).getAllByRole("button", { name: "Twin" });
    if (second === undefined) throw new Error("the second folder is missing");
    await user.click(second);
    expect(shown()).toContain("Second twin");
    expect(shown()).not.toContain("First twin");
    rerender(
      inHost(
        shell({
          navigation: navigation(twins([{ label: "New", href: "/new", isCurrent: false }])),
        }),
      ),
    );
    expect(shown()).toContain("Second twin");
    expect(shown()).not.toContain("First twin");
    const keyWarnings = errors.mock.calls.filter((call) => String(call[0]).includes("same key"));
    expect(keyWarnings).toEqual([]);
  });

  it("open a folder again when a move to another page puts the page inside it", () => {
    const opened = (open: boolean): DocsNavEntry[] => [
      {
        folder: "Writing",
        items: [{ label: "Code", href: "/code", isCurrent: open }],
        defaultOpen: open,
      },
    ];
    const { rerender } = render(inHost(shell({ navigation: navigation(opened(false)) })));
    expect(shown()).not.toContain("Code");
    rerender(inHost(shell({ navigation: navigation(opened(true)) })));
    expect(shown()).toContain("Code");
    // Moving out leaves it as the reader has it.
    rerender(inHost(shell({ navigation: navigation(opened(false)) })));
    expect(shown()).toContain("Code");
  });

  it("are in a phone's menu too, between the banner and the footer", async () => {
    const user = userEvent.setup();
    render(inHost(shell({ navigation: navigation() })));
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = await screen.findByRole("navigation", { name: "Main pages" });
    expect(within(menu).getByText("Banner of the sidebar")).toBeTruthy();
    expect(
      within(menu).getByRole("link", { name: "Source opens in a new tab" }).getAttribute("target"),
    ).toBe("_blank");
    expect(within(menu).getByText("Footer of the sidebar")).toBeTruthy();
  });

  it("draw a sidebar of one folder, or of a separator alone, as a sidebar", async () => {
    const { unmount } = render(
      inHost(shell({ navigation: navigation([{ folder: "Only", items: [], defaultOpen: true }]) })),
    );
    expect(within(side()).getByRole("button", { name: "Only", expanded: true })).toBeTruthy();
    unmount();
    render(inHost(shell({ navigation: navigation([{ separator: "Alone" }]) })));
    await act(async () => undefined);
    expect(within(side()).getByText("Alone")).toBeTruthy();
    await waitFor(() => expect(within(side()).queryAllByRole("link")).toHaveLength(0));
  });
});

describe("the focus when the page changes", () => {
  const navigation: DocsNavigation = {
    label: "Guide",
    entries: [
      { label: "Start", href: "/guide/start", isCurrent: false },
      { label: "Next", href: "/guide/next", isCurrent: false },
    ],
  };
  const page = (pathname: string) => inHost(shell({ navigation }), makeHost({ pathname }));
  // The menu of a phone lists the same links after the sidebar.
  const link = () => screen.getAllByRole("link", { name: "Next" })[0]!;
  const button = () => screen.getByRole("button", { name: /dark|light/i });
  const main = () => screen.getByRole("main");
  const nothing = () => document.body;

  afterEach(() => window.history.replaceState(null, "", window.location.pathname));

  // As TanStack Router does it: the page has the new path first, the browser's address follows in a
  // microtask that was queued before the page was drawn.
  const moveTo = async (rerender: (ui: ReactNode) => void, pathname: string, hash: string) => {
    queueMicrotask(() => window.history.replaceState(null, "", hash === "" ? "?" : hash));
    await act(async () => rerender(page(pathname)));
  };

  it.each([
    ["a followed link", link, "/guide/next", "", main],
    ["the page", main, "/guide/next", "", main],
    ["a button", button, "/guide/next", "", button],
    ["nothing", nothing, "/guide/next", "", nothing],
    ["a followed link, to a part of the page", link, "/guide/next", "#part", nothing],
    ["the page, to a part of the page", main, "/guide/next", "#part", nothing],
    ["a button, to a part of the page", button, "/guide/next", "#part", button],
    ["nothing, to a part of the page", nothing, "/guide/next", "#part", nothing],
    ["a link, when the page stays", link, "/guide/start", "", link],
    ["the page, when it stays", main, "/guide/start", "#part", main],
  ] as const)("moves on from %s", async (_name, from, pathname, hash, to) => {
    const { rerender } = render(page("/guide/start"));
    from().focus();
    expect(document.activeElement).toBe(from());
    const focus = vi.spyOn(main(), "focus");
    await moveTo(rerender, pathname, hash);
    expect(document.activeElement).toBe(to());
    for (const call of focus.mock.calls) expect(call).toEqual([{ preventScroll: true }]);
  });

  // What had the focus last, which the browser goes on from.
  const partsFocused = () => {
    const ids: string[] = [];
    document.addEventListener("focusin", (event) => {
      if (event.target instanceof HTMLElement && event.target.id !== "") ids.push(event.target.id);
    });
    return ids;
  };
  const addPart = (id: string) => {
    const part = document.createElement("h2");
    part.id = id;
    main().append(part);
    return part;
  };

  it("goes on from the part the address names, once the page that has it is drawn", async () => {
    const { rerender } = render(page("/guide/start"));
    const old = addPart("选项卡");
    link().focus();
    const ids = partsFocused();
    await moveTo(rerender, "/guide/next", `#${encodeURIComponent("选项卡")}`);
    expect(document.activeElement).toBe(old);
    old.remove();
    const part = addPart("选项卡");
    await waitFor(() => expect(document.activeElement).toBe(part));
    expect(ids).toEqual(["选项卡", "选项卡"]);
    // Once the reader goes on, the heading is as it was.
    button().focus();
    expect(part.outerHTML).toBe('<h2 id="选项卡"></h2>');
  });

  it.each([
    ["the page", "", main],
    ["another part", "#other", () => document.getElementById("other")],
  ])("goes from a part to %s, although the page keeps the element", async (_name, hash, to) => {
    const { rerender } = render(page("/guide/start"));
    const part = addPart("part");
    link().focus();
    await moveTo(rerender, "/guide/next", "#part");
    expect(document.activeElement).toBe(part);
    addPart("other");
    await moveTo(rerender, "/guide/start", hash);
    expect(document.activeElement).toBe(to());
    expect(part.outerHTML).toBe('<h2 id="part"></h2>');
  });

  it("keeps the focus on the part when the reader goes to another window and back", async () => {
    const { rerender } = render(page("/guide/start"));
    const part = addPart("part");
    link().focus();
    await moveTo(rerender, "/guide/next", "#part");
    // The browser sends the event and leaves the element the page's focused one.
    fireEvent.blur(part);
    expect(part.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(part);
  });

  it("leaves the focus where the reader put it while the page was loading", async () => {
    const { rerender } = render(page("/guide/start"));
    link().focus();
    await moveTo(rerender, "/guide/next", "#part");
    button().focus();
    const ids = partsFocused();
    addPart("part");
    await act(async () => undefined);
    expect(ids).toEqual([]);
    expect(document.activeElement).toBe(button());
  });

  it("waits no longer for a part once the reader has gone to another one of the page", async () => {
    const { rerender } = render(page("/guide/start"));
    await moveTo(rerender, "/guide/next", "#part");
    window.history.replaceState(null, "", "#other");
    const ids = partsFocused();
    addPart("part");
    await act(async () => undefined);
    expect(ids).toEqual([]);
  });

  it.each([
    ["not after a new key", () => fireEvent.keyDown(document.body, { key: "Tab" }), false],
    ["not after a click", () => fireEvent.pointerDown(document.body), false],
    [
      "still after a key held down",
      () => fireEvent.keyDown(document.body, { key: "Enter", repeat: true }),
      true,
    ],
  ])("gives a part drawn late the focus, %s", async (_name, press, gets) => {
    const { rerender } = render(page("/guide/start"));
    link().focus();
    await moveTo(rerender, "/guide/next", "#part");
    press();
    const ids = partsFocused();
    addPart("part");
    await act(async () => undefined);
    expect(ids).toEqual(gets ? ["part"] : []);
  });

  it.each(["outline-color: red;", "outline: red solid 2px;", "outline-style: dotted !important;"])(
    "gives a part its own style back: %s",
    async (style) => {
      const { rerender } = render(page("/guide/start"));
      const part = addPart("part");
      part.setAttribute("style", style);
      // The browser may write the same declarations in another order.
      const declarations = () => part.style.cssText.split("; ").map((one) => one.replace(";", ""));
      const before = declarations().toSorted();
      link().focus();
      await moveTo(rerender, "/guide/next", "#part");
      expect(part.style.getPropertyValue("outline-style")).toBe("none");
      button().focus();
      expect(declarations().toSorted()).toEqual(before);
      expect(part.hasAttribute("tabindex")).toBe(false);
    },
  );

  it("leaves a part as it was when it cannot take the focus", async () => {
    const { rerender } = render(page("/guide/start"));
    const part = addPart("part");
    // As the browser does for one in a closed accordion.
    part.focus = () => undefined;
    link().focus();
    await moveTo(rerender, "/guide/next", "#part");
    expect(part.outerHTML).toBe('<h2 id="part"></h2>');
  });

  it("leaves the focus in a control of the page that Tab does not reach", async () => {
    const { rerender } = render(page("/guide/start"));
    const field = document.createElement("textarea");
    field.tabIndex = -1;
    main().append(field);
    field.focus();
    await moveTo(rerender, "/guide/next", "");
    expect(document.activeElement).toBe(field);
  });

  it("waits no longer for a part after the next move", async () => {
    const { rerender } = render(page("/guide/start"));
    await moveTo(rerender, "/guide/next", "#part");
    await moveTo(rerender, "/guide/start", "");
    const ids = partsFocused();
    addPart("part");
    await act(async () => undefined);
    expect(ids).toEqual([]);
  });

  it("is not taken when the page first shows", () => {
    render(page("/guide/start"));
    expect(document.activeElement).toBe(document.body);
  });
});
