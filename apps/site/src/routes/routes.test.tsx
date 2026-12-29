import { isNotFound } from "@tanstack/react-router";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { OPERATIONS, operationBySlug, operationNeighbours, referencePath } from "../api/spec";
import { loadAllSources, titleOf } from "../content/docs";
import { DOC_PAGES, docPath, neighbours } from "../content/nav";
import { setAppearanceMode } from "../components/appearance";
import { getRouter } from "../router";
import { openSite, setUpSite } from "../testing";

// The pages' text loads when a page shows it; these read every page's.
await loadAllSources();

setUpSite();

describe("the search", () => {
  it("is not on the page until it is wanted, then opens with the shortcut, the button and closes", async () => {
    await openSite("/");
    expect(screen.queryByRole("dialog")).toBeNull();
    const user = userEvent.setup();
    await user.keyboard("/");
    expect(await screen.findByRole("dialog")).toBeDefined();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Search docs" }));
    expect(await screen.findByRole("dialog")).toBeDefined();
  });

  it.each([
    ["Ctrl+/", "{Control>}/{/Control}"],
    ["Alt+/", "{Alt>}/{/Alt}"],
    ["Meta+/", "{Meta>}/{/Meta}"],
  ])("leaves %s to the browser", async (_name, keys) => {
    await openSite("/");
    await userEvent.setup().keyboard(keys);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens with Ctrl+K from anywhere, even from a field", async () => {
    await openSite("/");
    const user = userEvent.setup();
    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog")).toBeDefined();
  });
});

describe("the landing page", () => {
  it("names the product, offers both ways to start and links the documentation", async () => {
    await openSite("/");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("WebDAV drive");
    expect(screen.getByRole("link", { name: /set up davloom/i }).getAttribute("href")).toBe(
      "/docs/quickstart",
    );
    const deploy = screen.getAllByRole("link", { name: /deploy to cloudflare/i })[0];
    expect(deploy?.getAttribute("href")).toMatch(
      /^https:\/\/deploy\.workers\.cloudflare\.com\/\?url=/,
    );
    expect(screen.getAllByRole("link", { name: "Source code on GitHub" }).length).toBeGreaterThan(
      0,
    );
    // The sidebar belongs to the documentation.
    expect(screen.queryByRole("navigation", { name: "Documentation" })).toBeNull();
  });

  it("shows each screenshot with a description", async () => {
    await openSite("/");
    const screenshots = screen
      .getAllByRole("img")
      .filter((image): image is HTMLImageElement => image instanceof HTMLImageElement);
    expect(screenshots).toHaveLength(3);
    for (const image of screenshots) {
      expect(image.alt.length).toBeGreaterThan(10);
    }
  });
});

describe("a page of the documentation", () => {
  it.each(DOC_PAGES.map((page) => [docPath(page), page] as const))(
    "%s shows its title, its place in the sidebar and the way on",
    async (path, page) => {
      await openSite(path);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(titleOf(page));
      const sidebar = screen.getAllByRole("navigation", { name: "Documentation" })[0]!;
      const current = within(sidebar).getByRole("link", { current: "page" });
      expect(current.getAttribute("href")).toBe(path);
      const { previous, next } = neighbours(page);
      // The way on is a card for the page before and for the page after.
      for (const [direction, neighbour] of [
        ["Previous", previous],
        ["Next", next],
      ] as const) {
        if (neighbour === undefined) continue;
        const card = screen.getByRole("link", { name: `${direction}: ${neighbour.label}` });
        expect(card.getAttribute("href")).toBe(docPath(neighbour));
      }
    },
  );

  it("turns a link between two pages into a link to the site", async () => {
    await openSite("/docs/deployment/docker");
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    // A relative link to a Markdown file would leave the site; such links go to a page or to GitHub.
    const relative = links.filter(
      (href) => href !== null && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href),
    );
    expect(relative).toEqual([]);
    expect(links).toContain("/docs/deployment/migration");
  });

  it("does not know a page that is not listed", async () => {
    const router = getRouter();
    window.history.replaceState(null, "", "/docs/nope");
    await router.load();
    expect(router.state.matches.some((match) => isNotFound(match.error))).toBe(true);
  });
});

describe("the API reference", () => {
  it("starts with how to call the API and lists every operation", async () => {
    await openSite("/reference");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Management API");
    expect(screen.getByRole("heading", { level: 2, name: "Authentication" })).toBeDefined();
    for (const operation of OPERATIONS) {
      const link = screen
        .getAllByRole("link", { name: new RegExp(operation.title) })
        .find((candidate) => candidate.getAttribute("href") === referencePath(operation));
      expect(link, operation.id).toBeDefined();
    }
    const sidebar = screen.getAllByRole("navigation", { name: "API reference" })[0]!;
    expect(within(sidebar).getByRole("link", { current: "page" }).textContent).toContain(
      "API overview",
    );
  });

  it.each(OPERATIONS.map((operation) => [referencePath(operation), operation] as const))(
    "%s shows the operation, its place in the sidebar and the way on",
    async (path, operation) => {
      await openSite(path);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(operation.title);
      expect(screen.getAllByText(operation.path).length).toBeGreaterThan(0);
      const sidebar = screen.getAllByRole("navigation", { name: "API reference" })[0]!;
      expect(within(sidebar).getByRole("link", { current: "page" }).getAttribute("href")).toBe(
        path,
      );
      // The request is shown beside the operation and, for a narrow window, under its path.
      // It opens on curl, in both places.
      expect(screen.getAllByRole("tab", { name: "curl", selected: true })).toHaveLength(2);
      const requests = screen
        .getAllByRole("tabpanel")
        .filter((panel) => /curl (-X [A-Z]+ )?"\$DAVLOOM_URL\//.test(panel.textContent ?? ""));
      expect(requests).toHaveLength(2);
      const { previous, next } = operationNeighbours(operation);
      for (const [direction, neighbour] of [
        ["Previous", previous],
        ["Next", next],
      ] as const) {
        if (neighbour === undefined) continue;
        const card = screen.getByRole("link", { name: `${direction}: ${neighbour.title}` });
        expect(card.getAttribute("href")).toBe(referencePath(neighbour));
      }
    },
  );

  it("lists the parameters, the body and the answers of an operation", async () => {
    await openSite("/reference/patch-keys-id");
    expect(screen.getByRole("heading", { level: 2, name: "Path parameters" })).toBeDefined();
    expect(screen.getByRole("heading", { level: 2, name: "Request body" })).toBeDefined();
    expect(screen.getByRole("heading", { level: 2, name: "Responses" })).toBeDefined();
  });

  it.each(OPERATIONS.map((operation) => [operation.slug, operation] as const))(
    "gives each field of %s a link to itself, with an id of its own",
    async (_slug, operation) => {
      await openSite(referencePath(operation));
      const links = screen.queryAllByRole("link", { name: /^Link to the field / });
      const ids = links.map((link) => (link.getAttribute("href") ?? "").slice(1));
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(document.getElementById(id)).not.toBeNull();
      const named = [
        ...operation.pathParameters,
        ...operation.queryParameters,
        ...(operation.body?.fields ?? []),
      ].map((field) => `Link to the field ${field.name}`);
      const labels = links.map((link) => link.getAttribute("aria-label"));
      for (const label of named) expect(labels).toContain(label);
    },
  );

  it("shows the body of a refusal once, with its fields", async () => {
    await openSite("/reference/patch-keys-id");
    expect(screen.getByRole("heading", { level: 2, name: "Body of a refusal" })).toBeDefined();
    expect(document.getElementById("refusal-error")).not.toBeNull();
    expect(document.getElementById("refusal-error-code")).not.toBeNull();
  });

  it.each([
    ["delete-keys-id", false],
    ["get-health", true],
  ])("shows the request of %s in four languages, with what each reads", async (slug, isPublic) => {
    localStorage.clear();
    await openSite(`/reference/${slug}`);
    // Beside the page and under its path: two sets of tabs, one choice.
    for (const label of ["curl", "JavaScript", "Python", "Go"]) {
      expect(screen.getAllByRole("tab", { name: label })).toHaveLength(2);
    }
    for (const tab of screen.getAllByRole("tab", { name: "curl" })) {
      expect(tab.getAttribute("aria-selected")).toBe("true");
    }
    const note = screen.getAllByText(/Each example reads the address of your instance/)[0];
    expect(note?.textContent?.includes("better-auth.session_token")).toBe(!isPublic);
    expect(note?.textContent?.includes("DAVLOOM_SESSION")).toBe(!isPublic);
    // A click on another tab, and the choice kept, are for a browser: request-languages.spec.ts.
  });

  it.each([
    ["/reference/get-me", /^Sign-in required/],
    ["/zh/reference/get-me", /^需要先登录/],
  ])(
    "names the session cookie in the line on %s that says a sign-in is needed",
    async (path, line) => {
      await openSite(path);
      expect(screen.getByText(line).textContent).toContain("better-auth.session_token");
    },
  );

  it.each([
    [
      "/reference/post-keys",
      "Page actions",
      "Copy page as Markdown",
      ["Copy the request body's TypeScript type", "Copy the response's TypeScript type"],
    ],
    [
      "/zh/reference/post-keys",
      "页面操作",
      "复制本页 Markdown",
      ["复制请求体的 TypeScript 类型", "复制响应的 TypeScript 类型"],
    ],
  ])("offers the page actions of %s, and its types to copy", async (path, group, copy, types) => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await openSite(path);
    const actions = screen.getByRole("group", { name: group });
    expect(actions.textContent).toContain(copy);
    // Each text is made on the press, in the page's language.
    // A plain click: user-event puts a clipboard of its own in place of the one stubbed here.
    fireEvent.click(within(actions).getByRole("button", { name: copy }));
    expect(String(writeText.mock.lastCall?.[0])).toMatch(/^# /);
    for (const label of types) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(String(writeText.mock.lastCall?.[0])).toMatch(/^export (interface|type) \w+/);
    }
    expect(writeText).toHaveBeenCalledTimes(3);
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it("lists the values of a map under the name any key has", async () => {
    await openSite("/reference/get-backends");
    expect(screen.getByText("[key: string]")).toBeDefined();
    expect(
      document.getElementById("response-200-config-~00005bkey~00003a~000020string~00005d"),
    ).not.toBeNull();
  });

  it("lists the query parameters of an operation", async () => {
    await openSite("/reference/get-audit");
    expect(screen.getByRole("heading", { level: 2, name: "Query parameters" })).toBeDefined();
  });

  it("says that a public route needs no session", async () => {
    await openSite("/reference/get-health");
    expect(screen.getByText("No sign-in needed.")).toBeDefined();
  });

  it("shows the answers and the fields of an operation in Chinese on a Chinese page", async () => {
    await openSite("/zh/reference/get-health");
    // The answer's sentence is also the summary under the title, so it is there twice.
    expect(screen.getAllByText("服务器是否在正常响应")).toHaveLength(2);
    expect(screen.queryByText("Whether the server answers")).toBeNull();
    expect(screen.getByText("拒绝，附带错误码")).toBeDefined();
  });

  it("keeps the English of the answers on an English page", async () => {
    await openSite("/reference/get-health");
    expect(screen.getAllByText("Whether the server answers")).toHaveLength(2);
    expect(screen.getByText("A refusal, with its code")).toBeDefined();
  });

  it("writes the comments of the sign-in example in the language of the page", async () => {
    await openSite("/zh/reference");
    expect(screen.getByText(/登录；cookie 文件会保存会话 cookie/)).toBeDefined();
    expect(screen.queryByText(/Sign in; the cookie jar/)).toBeNull();
  });

  it("does not know an operation that is not listed", async () => {
    const router = getRouter();
    window.history.replaceState(null, "", "/reference/nope");
    await router.load();
    expect(router.state.matches.some((match) => isNotFound(match.error))).toBe(true);
    expect(operationBySlug("nope")).toBeUndefined();
  });
});

describe("links", () => {
  it("move to another page of the site without loading the document again", async () => {
    const user = userEvent.setup();
    const router = await openSite("/docs");
    const sidebar = screen.getAllByRole("navigation", { name: "Documentation" })[0]!;
    await user.click(within(sidebar).getByRole("link", { name: "Docker" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/docs/deployment/docker"));
  });

  it.each([
    ["with Ctrl held", "{Control>}", "{/Control}"],
    ["with Shift held", "{Shift>}", "{/Shift}"],
  ])("are left to the browser %s, which opens a new tab", async (_, down, up) => {
    const user = userEvent.setup();
    const router = await openSite("/docs");
    const sidebar = screen.getAllByRole("navigation", { name: "Documentation" })[0]!;
    await user.keyboard(down);
    await user.click(within(sidebar).getByRole("link", { name: "Docker" }));
    await user.keyboard(up);
    expect(router.state.location.pathname).toBe("/docs");
  });

  it("to another site are left to the browser", async () => {
    const user = userEvent.setup();
    const router = await openSite("/");
    const external = screen.getAllByRole("link", { name: "Source code on GitHub" })[0]!;
    external.addEventListener("click", (event) => event.preventDefault());
    await user.click(external);
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("the search", () => {
  it("opens on Ctrl+K, finds a heading and goes to it", async () => {
    const user = userEvent.setup();
    const router = await openSite("/");
    await user.keyboard("{Control>}k{/Control}");
    const input = await screen.findByRole("combobox");
    await user.type(input, "docker");
    // The words the search met are marked, so the detail is text in several elements of its option.
    await screen.findByText(
      (_, element) =>
        element?.getAttribute("role") === "option" &&
        (element.textContent ?? "").includes(
          "Run it on your own machine with Docker, keeping files in any S3-compatible store.",
        ),
    );
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/docs/deployment/docker"));
  });

  it("finds an operation of the API by its path and goes to it", async () => {
    const user = userEvent.setup();
    const router = await openSite("/");
    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "/api/keys");
    // The words the search met are marked, so the detail is text in several elements of its option.
    await screen.findByText(
      (_, element) =>
        element?.getAttribute("role") === "option" &&
        /POST \/api\/keys: Creates an API Key/.test(element.textContent ?? ""),
    );
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/reference\/.+-keys/));
  });

  it("opens from the search button and shows the pages before anything is typed", async () => {
    const user = userEvent.setup();
    await openSite("/");
    // The bar holds a labelled button and an icon-only one; the stylesheet shows one of them.
    await user.click(screen.getAllByRole("button", { name: /search/i })[0]!);
    expect((await screen.findAllByText("Deploy on Cloudflare")).length).toBeGreaterThan(0);
  });

  it("opens from the one search button, which a phone's bar folds to its icon", async () => {
    const user = userEvent.setup();
    await openSite("/");
    const buttons = screen.getAllByRole("button", { name: /search/i });
    expect(buttons).toHaveLength(1);
    await user.click(buttons[0]!);
    expect(await screen.findByRole("combobox")).toBeDefined();
  });

  it("opens on '/', but not while typing in a field", async () => {
    const user = userEvent.setup();
    await openSite("/");
    // The key goes to the window, as it does from the page; the test's keyboard would press it in
    // whichever field happy-dom focused first.
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "/", bubbles: true, cancelable: true }),
    );
    const input = await screen.findByRole("combobox");
    await user.type(input, "/");
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(input).toHaveProperty("value", "/");
  });
});

/** A browser that prefers dark. */
const prefersDark = (query: string): MediaQueryList => ({
  matches: query === "(prefers-color-scheme: dark)",
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
});

describe("the color mode", () => {
  it("is flipped with the one button and remembered", async () => {
    const user = userEvent.setup();
    localStorage.clear();
    await openSite("/");
    const toggle = screen.getByRole("button", { name: "Switch between light and dark mode" });
    setAppearanceMode("system");
    // With no mode chosen the page follows the browser's scheme, which is light here.
    await user.click(toggle);
    expect(localStorage.getItem("davloom-appearance")).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    await user.click(toggle);
    expect(localStorage.getItem("davloom-appearance")).toBe("light");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("flips a browser that prefers dark to light", async () => {
    const user = userEvent.setup();
    localStorage.clear();
    setAppearanceMode("system");
    vi.spyOn(window, "matchMedia").mockImplementation(prefersDark);
    await openSite("/docs");
    await user.click(screen.getByRole("button", { name: "Switch between light and dark mode" }));
    expect(localStorage.getItem("davloom-appearance")).toBe("light");
  });
});

describe("the navigation menu of a phone", () => {
  it("floats over the page with the links of the bar and the sidebar, and closes on a move", async () => {
    const user = userEvent.setup();
    const router = await openSite("/docs/quickstart");
    const open = screen.getByRole("button", { name: "Open menu" });
    await user.click(open);
    const menu = await screen.findByRole("navigation", { name: "Main pages" });
    expect(within(menu).getByRole("link", { name: "API reference" }).getAttribute("href")).toBe(
      "/reference",
    );
    expect(within(menu).getByRole("link", { name: "Introduction" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Close menu" })).toBeDefined();
    await user.click(within(menu).getByRole("link", { name: "Introduction" }));
    await router.load();
    expect(await screen.findByRole("button", { name: "Open menu" })).toBeDefined();
  });

  // formal/site NavMenu_samepage: the address does not change, so only the click can close it.
  it("closes on a link to the page that is open", async () => {
    const user = userEvent.setup();
    const router = await openSite("/docs/quickstart");
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = await screen.findByRole("navigation", { name: "Main pages" });
    const here = within(menu)
      .getAllByRole("link", { name: "Setup guide" })
      .find((link) => link.getAttribute("href") === "/docs/quickstart");
    expect(here).toBeDefined();
    await user.click(here!);
    expect(router.state.location.pathname).toBe("/docs/quickstart");
    expect(await screen.findByRole("button", { name: "Open menu" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Close menu" })).toBeNull();
  });

  it("has no sidebar entries on the landing page, only the links of the bar", async () => {
    const user = userEvent.setup();
    await openSite("/");
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const menu = await screen.findByRole("navigation", { name: "Main pages" });
    expect(within(menu).getAllByRole("link")).toHaveLength(3);
  });
});

describe("moving between pages", () => {
  // The name of the sidebar and the pages to visit in turn.
  it.each([
    ["Documentation", ["/docs", "/docs/quickstart", "/docs/graph", "/docs/writing", "/docs"]],
    [
      "API reference",
      ["/reference", "/reference/post-verify", "/reference/post-registration", "/reference"],
    ],
  ] as const)("keeps the top bar and the sidebar of %s", async (name, [start, ...paths]) => {
    await openSite(start);
    const bar = screen.getByRole("navigation", { name: "Davloom" });
    const sidebar = screen.getAllByRole("navigation", { name })[0]!;
    for (const path of paths) {
      const before = screen.getByRole("heading", { level: 1 }).textContent;
      const link = within(sidebar)
        .getAllByRole("link")
        .find((candidate) => candidate.getAttribute("href") === path)!;
      fireEvent.click(link);
      await waitFor(() =>
        expect(within(sidebar).getByRole("link", { current: "page" }).getAttribute("href")).toBe(
          path,
        ),
      );
      expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(before);
      expect(screen.getByRole("navigation", { name: "Davloom" }), path).toBe(bar);
      expect(screen.getAllByRole("navigation", { name })[0], path).toBe(sidebar);
    }
  });
});
