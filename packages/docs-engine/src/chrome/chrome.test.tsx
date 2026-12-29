import { LinkProvider } from "@astryxdesign/core/Link";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { createAppearance } from "./appearance";
import { DocsLink } from "./DocsLink";
import { DocsShell } from "./DocsShell";
import {
  DocsChromeProvider,
  DocsNavigationProvider,
  useDocsChrome,
  type DocsChromeHost,
  type DocsFind,
  type DocsSearchResult,
} from "./host";
import type { DocsNavigation, DocsTopLink } from "./nav";

// The chrome with a host made of plain values: no router, no content, no site. What the host
// provides is exactly what these tests change.

const RESULTS: readonly DocsSearchResult[] = [
  { href: "/guide/start", label: "Getting started", detail: "The first steps", group: "Guide" },
  { href: "/guide/deploy#ports", label: "Ports", detail: "Which ports open", group: "Guide" },
];

/** A host that remembers what the chrome asked of it. */
const makeHost = (
  overrides: Partial<DocsChromeHost> = {},
  find: DocsFind = (query) =>
    RESULTS.filter((result) => result.label.toLowerCase().includes(query)),
) => {
  const navigate = vi.fn<DocsChromeHost["navigate"]>();
  const replaceUrl = vi.fn<DocsChromeHost["replaceUrl"]>();
  const rememberLanguage = vi.fn<DocsChromeHost["rememberLanguage"]>();
  const load = vi.fn(() => Promise.resolve(find));
  const host: DocsChromeHost = {
    pathname: "/guide/start",
    navigate,
    replaceUrl,
    languages: [
      { locale: "en", name: "English", href: "/guide/start" },
      { locale: "zh-CN", name: "简体中文", href: "/zh/guide/start" },
    ],
    rememberLanguage,
    search: { load },
    appearance: createAppearance("docs-chrome-test"),
    ...overrides,
  };
  return { host, navigate, replaceUrl, rememberLanguage, load };
};

const LINKS: readonly DocsTopLink[] = [
  { label: "Guide", href: "/guide", isSelected: true },
  { label: "Reference", href: "/reference", isSelected: false },
];

const NAVIGATION: DocsNavigation = {
  label: "Guide pages",
  entries: [
    { label: "Overview", href: "/guide", isCurrent: false },
    {
      title: "Basics",
      items: [
        { label: "Getting started", href: "/guide/start", isCurrent: true },
        { label: "Ports", href: "/guide/deploy", isCurrent: false, endContent: <b>new</b> },
      ],
    },
  ],
};

const inHost = (
  ui: ReactNode,
  host: DocsChromeHost,
  { locale = "en" }: { locale?: string } = {},
) => (
  <DocsEngineProvider locale={locale}>
    <DocsChromeProvider host={host}>
      <LinkProvider component={DocsLink}>{ui}</LinkProvider>
    </DocsChromeProvider>
  </DocsEngineProvider>
);

const shell = (props: { navigation?: DocsNavigation; actions?: ReactNode } = {}) => (
  <DocsShell
    brand={{ name: "Acme", href: "/", logo: <i data-testid="logo" /> }}
    links={LINKS}
    {...props}
  >
    <p>page</p>
  </DocsShell>
);

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/guide/start");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const Probe = () => {
  useDocsChrome();
  return null;
};

describe("the chrome without a host", () => {
  it("says what is missing, which is a mistake of the host", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow("needs a DocsChromeProvider");
  });
});

describe("the frame", () => {
  it("names the site, links to its home and lists the host's links, marking the section", () => {
    const { host } = makeHost();
    render(inHost(shell(), host));
    const bar = screen.getByRole("navigation", { name: "Acme" });
    expect(within(bar).getByTestId("logo")).toBeTruthy();
    expect(within(bar).getByRole("link", { name: /Acme/ }).getAttribute("href")).toBe("/");
    // The phone's menu holds the same links, so the bar's own are told by their class.
    const own = (name: string) =>
      within(bar)
        .getAllByRole("link", { name, hidden: true })
        .find((link) => link.classList.contains("astryx-top-nav-item"));
    expect(own("Guide")?.getAttribute("aria-current")).toBe("page");
    expect(own("Reference")?.getAttribute("href")).toBe("/reference");
    expect(own("Reference")?.hasAttribute("aria-current")).toBe(false);
  });

  it("puts the host's buttons after the color mode", () => {
    const { host } = makeHost();
    render(inHost(shell({ actions: <button type="button">Source</button> }), host));
    expect(screen.getByRole("button", { name: "Source" })).toBeTruthy();
  });

  it("has a sidebar only when the page passes navigation, and lists its pages with the current one marked", () => {
    const { host } = makeHost();
    const { unmount } = render(inHost(shell(), host));
    expect(screen.queryByRole("navigation", { name: "Guide pages" })).toBeNull();
    unmount();
    render(inHost(shell({ navigation: NAVIGATION }), host));
    const side = screen.getByRole("navigation", { name: "Guide pages" });
    expect(
      within(side)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("aria-current") === "page"]),
    ).toEqual([
      ["Overview", false],
      ["Getting started", true],
      ["Portsnew", false],
    ]);
    expect(within(side).getByText("Basics")).toBeTruthy();
    expect(within(side).getByText("new")).toBeTruthy();
  });

  it("marks the page as hydrated, for a script that acts on the prerendered page", () => {
    const { host } = makeHost();
    document.documentElement.removeAttribute("data-hydrated");
    render(inHost(shell(), host));
    expect(document.documentElement.getAttribute("data-hydrated")).toBe("true");
  });

  it("speaks the language it is in, with the host's own words above the engine's", () => {
    const { host } = makeHost();
    render(
      <DocsEngineProvider locale="zh-CN" messages={{ "search.trigger": "查找文档" }}>
        <DocsChromeProvider host={host}>{shell()}</DocsChromeProvider>
      </DocsEngineProvider>,
    );
    expect(screen.getByRole("button", { name: "查找文档" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "切换语言" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "切换浅色或深色模式" })).toBeTruthy();
  });
});

describe("the menu of a phone", () => {
  it("lists the links and the sidebar, and closes when a link in it is followed", async () => {
    const user = userEvent.setup();
    const { host } = makeHost();
    render(inHost(shell({ navigation: NAVIGATION }), host));
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = await screen.findByRole("navigation", { name: "Main pages" });
    expect(within(menu).getByRole("link", { name: "Reference" })).toBeTruthy();
    expect(within(menu).getByRole("link", { name: "Getting started" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close menu" })).toBeTruthy();
    fireEvent.click(within(menu).getByRole("link", { name: "Reference" }));
    await waitFor(() =>
      expect(screen.queryByRole("navigation", { name: "Main pages" })).toBeNull(),
    );
  });

  it("closes when the host's path changes, as a move to another page does", async () => {
    const user = userEvent.setup();
    const first = makeHost({ pathname: "/guide/start" });
    const { rerender } = render(inHost(shell({ navigation: NAVIGATION }), first.host));
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    await screen.findByRole("navigation", { name: "Main pages" });
    const second = makeHost({ pathname: "/guide/deploy" });
    rerender(inHost(shell({ navigation: NAVIGATION }), second.host));
    await waitFor(() =>
      expect(screen.queryByRole("navigation", { name: "Main pages" })).toBeNull(),
    );
  });
});

/** Clicks a link of the top bar, not the same link in the phone's menu. */
const click = (name: string, init: MouseEventInit = {}) => {
  const link = screen
    .getAllByRole("link", { name, hidden: true })
    .find((candidate) => candidate.classList.contains("astryx-top-nav-item"));
  if (link === undefined) throw new Error(`no link ${name} in the bar`);
  fireEvent.click(link, init);
};

describe("the link of the page", () => {
  it("goes through the host's navigate for a plain click on a path of the site", () => {
    const { host, navigate } = makeHost();
    render(inHost(shell(), host));
    click("Reference");
    expect(navigate).toHaveBeenCalledExactlyOnceWith("/reference");
  });

  it.each([
    ["a click with Ctrl", { ctrlKey: true }],
    ["a click with Meta", { metaKey: true }],
    ["a click with Shift", { shiftKey: true }],
    ["a click with Alt", { altKey: true }],
    ["a middle click", { button: 1 }],
  ])("leaves %s to the browser", (_name, init) => {
    const { host, navigate } = makeHost();
    render(inHost(shell(), host));
    click("Reference", init);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("leaves another site, a protocol-relative address, a file and a link with a target to the browser", () => {
    const { host, navigate } = makeHost();
    render(
      inHost(
        <>
          <DocsLink href="https://example.com/x">elsewhere</DocsLink>
          <DocsLink href="//example.com/x">relative</DocsLink>
          <DocsLink href="/x" target="_blank">
            blank
          </DocsLink>
          <DocsLink href="/guide/start.md">file</DocsLink>
          <DocsLink href="/llms.txt#top">text</DocsLink>
          <DocsLink href="#top">fragment</DocsLink>
          <DocsLink>nowhere</DocsLink>
        </>,
        host,
      ),
    );
    for (const name of ["elsewhere", "relative", "blank", "fragment", "file", "text"]) {
      const link = screen.getByText(name);
      // happy-dom would try to load the page; the click is the browser's, which the test only watches.
      link.addEventListener("click", (event) => event.preventDefault());
      fireEvent.click(link);
    }
    fireEvent.click(screen.getByText("nowhere"));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("runs the click handler it was given first, and gives way when that cancels the click", () => {
    const { host, navigate } = makeHost();
    const onClick = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    render(
      inHost(
        <DocsLink href="/guide" onClick={onClick}>
          guide
        </DocsLink>,
        host,
      ),
    );
    fireEvent.click(screen.getByText("guide"));
    expect(onClick).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("the navigation a link needs", () => {
  it("is the host's navigate alone, which a host can give above the rest of the chrome", () => {
    const navigate = vi.fn();
    render(
      <DocsNavigationProvider navigate={navigate}>
        <LinkProvider component={DocsLink}>
          <a href="/plain">plain</a>
          <DocsLink href="/guide">guide</DocsLink>
        </LinkProvider>
      </DocsNavigationProvider>,
    );
    fireEvent.click(screen.getByText("guide"));
    expect(navigate).toHaveBeenCalledExactlyOnceWith("/guide");
  });

  it("is said to be missing by a link with no provider above it", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<DocsLink href="/guide">guide</DocsLink>)).toThrow(
      "needs a DocsNavigationProvider or DocsChromeProvider",
    );
  });
});

describe("the color mode", () => {
  it("is flipped from the mode the page shows, through the host's appearance", async () => {
    const user = userEvent.setup();
    const appearance = createAppearance("docs-chrome-test-flip");
    const { host } = makeHost({ appearance });
    render(inHost(shell(), host));
    const toggle = screen.getByRole("button", { name: "Switch between light and dark mode" });
    await user.click(toggle);
    expect(localStorage.getItem("docs-chrome-test-flip")).toBe("dark");
    await user.click(toggle);
    expect(localStorage.getItem("docs-chrome-test-flip")).toBe("light");
  });

  it("starts from dark for a browser that prefers dark and no stored choice", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query === "(prefers-color-scheme: dark)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }));
    const appearance = createAppearance("docs-chrome-test-dark");
    const { host } = makeHost({ appearance });
    render(inHost(shell(), host));
    await user.click(screen.getByRole("button", { name: "Switch between light and dark mode" }));
    expect(localStorage.getItem("docs-chrome-test-dark")).toBe("light");
  });

  it("reads the mode from the host's store and flips it through the host's setMode", async () => {
    const user = userEvent.setup();
    const setMode = vi.fn();
    const subscribe = vi.fn(() => () => undefined);
    const { host } = makeHost({ appearance: { subscribe, getMode: () => "dark", setMode } });
    render(inHost(shell(), host));
    expect(subscribe).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Switch between light and dark mode" }));
    expect(setMode).toHaveBeenCalledExactlyOnceWith("light");
  });
});

describe("the language", () => {
  it.each([
    ["none", []],
    ["one", [{ locale: "en", name: "English", href: "/guide/start" }]],
  ])("has no menu where the host lists %s", (_name, languages) => {
    render(inHost(shell(), makeHost({ languages }).host));
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change language" })).toBeNull();
  });

  it("lists the host's languages by their own names, with this one checked", async () => {
    const user = userEvent.setup();
    const { host } = makeHost();
    render(inHost(shell(), host, { locale: "zh-CN" }));
    await user.click(screen.getByRole("button", { name: "切换语言" }));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => [item.textContent, item.getAttribute("href")])).toEqual([
      ["English", "/guide/start"],
      ["简体中文", "/zh/guide/start"],
    ]);
    expect(items[1]?.querySelector("svg")).not.toBeNull();
    expect(items[0]?.querySelector("svg")).toBeNull();
  });

  it.each([
    ["a click", () => fireEvent.click(screen.getByRole("menuitem", { name: "简体中文" }))],
    [
      "a middle click",
      () =>
        fireEvent(
          screen.getByRole("menuitem", { name: "简体中文" }),
          new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true }),
        ),
    ],
  ])("hands the host the language of %s to keep", async (_name, act) => {
    const user = userEvent.setup();
    const { host, rememberLanguage } = makeHost();
    render(inHost(shell(), host));
    await user.click(screen.getByRole("button", { name: "Change language" }));
    await screen.findByRole("menuitem", { name: "简体中文" });
    screen.getByRole("menuitem", { name: "简体中文" }).addEventListener("click", (event) => {
      event.preventDefault();
    });
    act();
    expect(rememberLanguage).toHaveBeenCalledExactlyOnceWith("zh-CN");
  });

  it("keeps nothing for a right click, which opens the browser's menu, or for a click elsewhere", async () => {
    const user = userEvent.setup();
    const { host, rememberLanguage } = makeHost();
    render(inHost(shell(), host));
    await user.click(screen.getByRole("button", { name: "Change language" }));
    const item = await screen.findByRole("menuitem", { name: "简体中文" });
    fireEvent(item, new MouseEvent("auxclick", { button: 2, bubbles: true, cancelable: true }));
    fireEvent.click(document.body);
    expect(rememberLanguage).not.toHaveBeenCalled();
  });
});

describe("the fragment of the address", () => {
  it("is left alone by a host that does not settle fragments", () => {
    window.history.replaceState(null, "", "/guide/start#nowhere");
    const { host, replaceUrl } = makeHost();
    render(inHost(shell(), host));
    expect(replaceUrl).not.toHaveBeenCalled();
  });

  it("is replaced by what the host settles on, and the part is scrolled into view", () => {
    window.history.replaceState(null, "", "/guide/start?from=a#%E5%AE%89%E8%A3%85");
    const target = document.createElement("h2");
    target.id = "install";
    const scroll = vi.fn();
    target.scrollIntoView = scroll;
    document.body.append(target);
    const settleFragment = vi.fn<NonNullable<DocsChromeHost["settleFragment"]>>(() => "install");
    const { host, replaceUrl } = makeHost({ settleFragment });
    render(inHost(shell(), host));
    const request = settleFragment.mock.calls[0]?.[0];
    expect(request?.locale).toBe("en");
    expect(request?.pathname).toBe("/guide/start");
    expect(request?.fragment).toBe("安装");
    expect(request?.exists("install")).toBe(true);
    expect(request?.exists("absent")).toBe(false);
    expect(replaceUrl).toHaveBeenCalledExactlyOnceWith("/guide/start?from=a#install");
    expect(scroll).toHaveBeenCalledOnce();
    target.remove();
  });

  it("is dropped from the address when the host settles on nothing", () => {
    window.history.replaceState(null, "", "/guide/start?x=1#nothing");
    const { host, replaceUrl } = makeHost({ settleFragment: () => "" });
    render(inHost(shell(), host));
    expect(replaceUrl).toHaveBeenCalledExactlyOnceWith("/guide/start?x=1");
  });

  it("is read as it is when it is no valid percent-encoding", () => {
    window.history.replaceState(null, "", "/guide/start#%E0%A4%A");
    const settleFragment = vi.fn<NonNullable<DocsChromeHost["settleFragment"]>>(
      (request) => request.fragment,
    );
    const { host, replaceUrl } = makeHost({ settleFragment });
    render(inHost(shell(), host));
    expect(settleFragment.mock.calls[0]?.[0].fragment).toBe("%E0%A4%A");
    expect(replaceUrl).not.toHaveBeenCalled();
  });

  it("is asked again when the language of the page changes, and not for a new host", () => {
    window.history.replaceState(null, "", "/guide/start#a");
    const settleFragment = vi.fn<NonNullable<DocsChromeHost["settleFragment"]>>(
      (request) => request.fragment,
    );
    const { host } = makeHost({ settleFragment });
    const { rerender } = render(inHost(shell(), host));
    expect(settleFragment).toHaveBeenCalledTimes(1);
    rerender(inHost(shell(), { ...host }));
    expect(settleFragment).toHaveBeenCalledTimes(1);
    rerender(inHost(shell(), host, { locale: "zh-CN" }));
    expect(settleFragment).toHaveBeenCalledTimes(2);
    expect(settleFragment.mock.calls[1]?.[0].locale).toBe("zh-CN");
  });
});

describe("the search", () => {
  it("is not loaded until the reader reaches for it", async () => {
    const user = userEvent.setup();
    const { host, load } = makeHost();
    render(inHost(shell(), host));
    expect(load).not.toHaveBeenCalled();
    await user.hover(screen.getByRole("button", { name: "Search docs" }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens with the keyboard shortcut and lists what the host's search answers for an empty query", async () => {
    const user = userEvent.setup();
    const { host, load } = makeHost({}, (query) => (query === "" ? RESULTS : []));
    render(inHost(shell(), host));
    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(await screen.findByText("Getting started")).toBeTruthy();
    expect(screen.getByText("Ports")).toBeTruthy();
    // Asked once, however many times it was reached for.
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("asks the host's search in the language of the page, and goes to the result that is chosen", async () => {
    const user = userEvent.setup();
    const find = vi.fn<DocsFind>((query) => (query === "" ? RESULTS : RESULTS.slice(1)));
    const { host, navigate } = makeHost({}, find);
    render(inHost(shell(), host, { locale: "zh-CN" }));
    await user.click(screen.getByRole("button", { name: "搜索文档" }));
    const input = await screen.findByRole("combobox");
    await user.type(input, "por");
    await screen.findByText(/Which ports open/);
    expect(find).toHaveBeenLastCalledWith("por", "zh-CN");
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith("/guide/deploy#ports"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("takes the answer of a search that is asynchronous", async () => {
    const user = userEvent.setup();
    const { host } = makeHost({}, () => Promise.resolve(RESULTS));
    render(inHost(shell(), host));
    await user.keyboard("/");
    expect(await screen.findByText("Which ports open")).toBeTruthy();
  });

  it("opens on '/' but not while typing in a field", async () => {
    const { host } = makeHost();
    render(
      inHost(
        <>
          {shell()}
          <input aria-label="field" />
        </>,
        host,
      ),
    );
    fireEvent.keyDown(screen.getByLabelText("field"), { key: "/" });
    expect(screen.queryByRole("dialog")).toBeNull();
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      fireEvent.keyDown(window, { key: "/", ...init });
    }
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "/" });
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("leaves the page standing when the host's index cannot be loaded", async () => {
    const user = userEvent.setup();
    const { host, load } = makeHost();
    load.mockRejectedValue(new Error("Failed to fetch dynamically imported module"));
    render(inHost(shell(), host));
    await user.keyboard("/");
    await waitFor(() => expect(load).toHaveBeenCalled());
    await user.hover(screen.getByRole("button", { name: "Search docs" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("page")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Search docs" })).toBeTruthy();
  });
});
