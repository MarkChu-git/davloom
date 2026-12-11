import { headingsOf } from "@davloom/docs-engine/headings";
import { isNotFound } from "@tanstack/react-router";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { OPERATIONS, referencePath } from "../api/spec";
import { loadAllSources, sourceOf, titleOf } from "../content/docs";
import { DOC_PAGES, docPath, neighbours, pageBySlug, pageText } from "../content/nav";
import { languageLinks } from "../i18n/head";
import { LANGUAGE_STORAGE_KEY } from "../i18n/locale";
import { operationText } from "../i18n/messages/content";
import { zhCN } from "../i18n/messages/zh-CN";
import { getRouter } from "../router";
import { openSite, setUpSite } from "../testing";

// The pages' text loads when a page shows it; these read every page's.
await loadAllSources();

setUpSite();

/** The anchor of a Chinese heading: its own words, as GitHub writes the anchor of one. */
const chineseAnchor = (slug: string, text: string): string => {
  const page = pageBySlug(slug);
  const id =
    page === undefined
      ? undefined
      : headingsOf(sourceOf(page, "zh-CN")).find((heading) => heading.text === text)?.id;
  expect(id, `${text} on ${slug}`).toBe(text);
  return id ?? "";
};

describe("the landing page in Chinese", () => {
  it("is in Chinese, and links the Chinese pages", async () => {
    await openSite("/zh");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("WebDAV 网盘");
    const start = screen.getAllByRole("link", { name: "部署指南" });
    expect(start.length).toBeGreaterThan(1);
    for (const link of start) expect(link.getAttribute("href")).toBe("/zh/docs/quickstart");
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href") ?? "");
    for (const href of links.filter((candidate) => candidate.startsWith("/"))) {
      expect(href === "/zh" || href.startsWith("/zh/"), href).toBe(true);
    }
    const screenshots = screen
      .getAllByRole("img")
      .filter((image): image is HTMLImageElement => image instanceof HTMLImageElement);
    expect(screenshots).toHaveLength(3);
    for (const image of screenshots) expect(image.alt).toMatch(/[一-鿿]/);
  });

  it("keeps the English landing page English, with links to the English pages", async () => {
    await openSite("/");
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href") ?? "");
    expect(links.some((href) => href.startsWith("/zh"))).toBe(false);
    expect(links).toContain("/docs/quickstart");
  });
});

describe("a page of the documentation in Chinese", () => {
  it.each(DOC_PAGES.map((page) => [docPath(page, "zh-CN"), page] as const))(
    "%s shows its title, its place in the sidebar and the way on",
    async (path, page) => {
      await openSite(path);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(titleOf(page, "zh-CN"));
      const sidebar = screen.getAllByRole("navigation", { name: "文档" })[0]!;
      expect(within(sidebar).getByRole("link", { current: "page" }).getAttribute("href")).toBe(
        path,
      );
      expect(screen.getAllByText(zhCN["doc.onThisPage"]).length).toBeGreaterThan(0);
      const { previous, next } = neighbours(page);
      for (const [direction, neighbour] of [
        [zhCN["pager.previous"], previous],
        [zhCN["pager.next"], next],
      ] as const) {
        if (neighbour === undefined) continue;
        const card = screen.getByRole("link", {
          name: `${direction}：${pageText(neighbour, "zh-CN").label}`,
        });
        expect(card.getAttribute("href")).toBe(docPath(neighbour, "zh-CN"));
      }
      expect(screen.getByRole("link", { name: zhCN["doc.edit"] }).getAttribute("href")).toContain(
        "/apps/site/content/zh-CN/",
      );
    },
  );

  it("turns a link between two pages into a link to the Chinese page, at its translated heading", async () => {
    await openSite("/zh/docs/quickstart");
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href") ?? "");
    expect(links).toContain(
      `/zh/docs/deployment/cloudflare#${chineseAnchor("deployment/cloudflare", "使用按钮部署")}`,
    );
    const relative = links.filter((href) => !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(href));
    expect(relative).toEqual([]);
  });
});

describe("the API reference in Chinese", () => {
  it("lists every operation in Chinese", async () => {
    await openSite("/zh/reference");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("管理 API");
    expect(screen.getByRole("heading", { level: 2, name: "身份验证" })).toBeDefined();
    for (const operation of OPERATIONS) {
      const link = screen
        .getAllByRole("link")
        .find((candidate) => candidate.getAttribute("href") === referencePath(operation, "zh-CN"));
      expect(link, operation.id).toBeDefined();
    }
    const sidebar = screen.getAllByRole("navigation", { name: "API 参考" })[0]!;
    expect(within(sidebar).getByRole("link", { current: "page" }).textContent).toContain("概览");
  });

  it.each(OPERATIONS.map((operation) => [referencePath(operation, "zh-CN"), operation] as const))(
    "%s shows the operation in Chinese",
    async (path, operation) => {
      await openSite(path);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
        operationText(operation, "zh-CN").title,
      );
      const sidebar = screen.getAllByRole("navigation", { name: "API 参考" })[0]!;
      expect(within(sidebar).getByRole("link", { current: "page" }).getAttribute("href")).toBe(
        path,
      );
      expect(screen.getByRole("heading", { level: 2, name: "响应" })).toBeDefined();
    },
  );

  it("says in Chinese whether a route needs a session, and links the error codes", async () => {
    await openSite("/zh/reference/get-keys");
    expect(screen.getByText(/需要先登录/)).toBeDefined();
    expect(screen.getByRole("link", { name: "身份验证" }).getAttribute("href")).toBe(
      "/zh/reference#authentication",
    );
    expect(screen.getByRole("link", { name: "管理 API 指南" }).getAttribute("href")).toBe(
      `/zh/docs/api#${chineseAnchor("api", "错误")}`,
    );
    cleanup();
    await openSite("/zh/reference/get-health");
    expect(screen.getByText("无需登录。")).toBeDefined();
  });

  it("marks the required fields in Chinese", async () => {
    await openSite("/zh/reference/post-keys");
    expect(screen.getAllByText("必填").length).toBeGreaterThan(0);
  });
});

describe("the language button", () => {
  it("is one button on every page, which names the language and offers both", async () => {
    await openSite("/docs/quickstart");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Change language" }));
    // The page's own menu of actions is in the page too, so only this menu's rows count.
    const items = (await screen.findAllByRole("menuitem")).filter((item) =>
      ["English", "简体中文"].includes(item.textContent),
    );
    expect(items.map((item) => item.textContent)).toEqual(["English", "简体中文"]);
    expect(items.map((item) => item.getAttribute("href"))).toEqual([
      "/docs/quickstart",
      "/zh/docs/quickstart",
    ]);
  });

  it("goes to the same page in the other language and remembers the choice", async () => {
    const router = await openSite("/docs/deployment/docker");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Change language" }));
    // A click on a row of the menu, as a keyboard's Enter makes one.
    fireEvent.click(await screen.findByRole("menuitem", { name: "简体中文" }));
    await waitFor(() => expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("zh-CN"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/zh/docs/deployment/docker"));
    await waitFor(() => expect(screen.getByRole("button", { name: "切换语言" })).toBeDefined());
    await user.click(screen.getByRole("button", { name: "切换语言" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "English" }));
    await waitFor(() => expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/docs/deployment/docker"));
  });

  // A click that opens the page in a new tab is the browser's: the row's own click handler is
  // never called for it, yet the language it names must be the one the new tab keeps.
  it.each([
    ["a Ctrl-click", (item: HTMLElement) => fireEvent.click(item, { ctrlKey: true })],
    ["a Meta-click", (item: HTMLElement) => fireEvent.click(item, { metaKey: true })],
    [
      "a middle click",
      (item: HTMLElement) =>
        fireEvent(item, new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true })),
    ],
  ])("remembers the language that %s opens in a new tab", async (_, open) => {
    await openSite("/docs/quickstart");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Change language" }));
    open(await screen.findByRole("menuitem", { name: "简体中文" }));
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("zh-CN");
  });

  it("does not take a right click for a choice", async () => {
    await openSite("/docs/quickstart");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Change language" }));
    const item = await screen.findByRole("menuitem", { name: "简体中文" });
    fireEvent(item, new MouseEvent("auxclick", { button: 2, bubbles: true, cancelable: true }));
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBeNull();
  });

  it("goes from the landing page to the other landing page", async () => {
    await openSite("/zh");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "切换语言" }));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.getAttribute("href"))).toEqual(["/", "/zh"]);
  });
});

// The script in <head> sends a reader to the page of their language with the fragment unchanged.
describe("the fragment of an address after the language script moved the reader", () => {
  const docker = "deployment/docker";

  it("keeps one the page has", async () => {
    const router = await openSite("/docs/deployment/docker#behind-a-reverse-proxy");
    expect(router.state.location.hash).toMatch(/behind-a-reverse-proxy$/);
    expect(window.location.hash).toBe("#behind-a-reverse-proxy");
  });

  it("turns the other language's anchor of a heading into the page's own", async () => {
    const anchor = chineseAnchor(docker, "放在反向代理之后");
    await openSite("/zh/docs/deployment/docker#behind-a-reverse-proxy");
    // The address holds a Chinese anchor percent-encoded, as a browser writes it.
    await waitFor(() => expect(decodeURIComponent(window.location.hash)).toBe(`#${anchor}`));
    expect(window.location.pathname).toBe("/zh/docs/deployment/docker");
    cleanup();
    await openSite(`/docs/deployment/docker#${encodeURIComponent(anchor)}`);
    await waitFor(() => expect(window.location.hash).toBe("#behind-a-reverse-proxy"));
  });

  it("turns the anchor a Chinese heading had before, section-n, into the one it has now", async () => {
    const page = pageBySlug(docker);
    const heading =
      page === undefined
        ? undefined
        : headingsOf(sourceOf(page, "zh-CN")).find((one) => one.text === "放在反向代理之后");
    expect(heading?.legacyId).toMatch(/^section(-\d+)?$/);
    await openSite(`/zh/docs/deployment/docker#${heading?.legacyId ?? ""}`);
    await waitFor(() => expect(decodeURIComponent(window.location.hash)).toBe(`#${heading?.id}`));
  });

  it("drops one that names nothing, and keeps the query", async () => {
    await openSite("/zh/docs/deployment/docker?from=a#no-such-heading");
    await waitFor(() => expect(window.location.hash).toBe(""));
    expect(window.location.search).toBe("?from=a");
    expect(window.location.pathname).toBe("/zh/docs/deployment/docker");
  });

  it("drops one that is no valid percent-encoding, as it names nothing", async () => {
    await openSite("/docs/deployment/docker#%E0%A4%A");
    await waitFor(() => expect(window.location.hash).toBe(""));
  });

  it("leaves a page without a fragment alone", async () => {
    await openSite("/zh/docs/deployment/docker");
    expect(window.location.hash).toBe("");
  });

  it("drops one on a page of the API reference that has no such part", async () => {
    await openSite("/zh/reference/get-keys#no-such-part");
    await waitFor(() => expect(window.location.hash).toBe(""));
  });
});

describe("the bar and the menu in Chinese", () => {
  it("has the links of the bar, in Chinese and in the Chinese pages", async () => {
    await openSite("/zh/docs/quickstart");
    const bar = screen.getByRole("navigation", { name: "Davloom" });
    const hrefs = (name: string) =>
      within(bar)
        .getAllByRole("link", { name })
        .map((link) => link.getAttribute("href"));
    expect(hrefs("文档")).toContain("/zh/docs");
    expect(hrefs("API 参考")).toContain("/zh/reference");
    expect(hrefs("部署指南")).toContain("/zh/docs/quickstart");
    expect(screen.getAllByRole("link", { name: /Davloom/ })[0]?.getAttribute("href")).toBe("/zh");
    expect(screen.getByRole("button", { name: "切换浅色或深色模式" })).toBeDefined();
    expect(screen.getByRole("button", { name: "搜索文档" })).toBeDefined();
    expect(screen.getByRole("button", { name: "打开菜单" })).toBeDefined();
  });

  it("searches the Chinese pages, and finds a heading by Chinese words", async () => {
    const router = await openSite("/zh/docs");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "搜索文档" }));
    const input = await screen.findByRole("combobox");
    await user.type(input, "反向代理");
    // The words the search met are marked, so the heading is text in several elements of its option.
    await user.click(
      await screen.findByText(
        (_, element) =>
          element?.getAttribute("role") === "option" &&
          (element.textContent ?? "").startsWith("放在反向代理之后"),
      ),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/zh/docs/deployment/docker"));
    expect(router.state.location.hash).toBe(chineseAnchor("deployment/docker", "放在反向代理之后"));
  });

  it("has nothing to show for words that match nothing", async () => {
    await openSite("/zh/docs");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "搜索文档" }));
    await user.type(await screen.findByRole("combobox"), "qqqqzzzz");
    expect((await screen.findAllByText(zhCN["search.empty"])).length).toBeGreaterThan(0);
  });
});

describe("an address that is no page", () => {
  it.each(["/fr/docs", "/fr", "/zh/docs/nope", "/zh/reference/nope"])(
    "%s is not known",
    async (path) => {
      const router = getRouter();
      window.history.replaceState(null, "", path);
      await router.load();
      expect(router.state.matches.some((match) => isNotFound(match.error))).toBe(true);
    },
  );
});

describe("the links of a page's head", () => {
  it("name the page and each of its languages", () => {
    expect(languageLinks("/docs/api", "zh-CN")).toEqual([
      { rel: "canonical", href: "https://davloom.hanyang.app/zh/docs/api" },
      { rel: "alternate", hrefLang: "en", href: "https://davloom.hanyang.app/docs/api" },
      { rel: "alternate", hrefLang: "zh-CN", href: "https://davloom.hanyang.app/zh/docs/api" },
      { rel: "alternate", hrefLang: "x-default", href: "https://davloom.hanyang.app/docs/api" },
    ]);
    expect(languageLinks("/", "en")[0]).toEqual({
      rel: "canonical",
      href: "https://davloom.hanyang.app/",
    });
  });

  it.each([
    ["/zh/docs/quickstart", "部署指南 | Davloom"],
    ["/docs/quickstart", "Setup guide | Davloom"],
    ["/zh", zhCN["meta.title"]],
    ["/zh/reference", "API 参考 | Davloom"],
    ["/zh/reference/get-keys", "列出密钥 | API 参考 | Davloom"],
  ])("%s has the title %j", async (path, title) => {
    const router = getRouter();
    window.history.replaceState(null, "", path);
    await router.load();
    const titles = router.state.matches.flatMap((match) =>
      (match.meta ?? []).flatMap((entry) =>
        entry !== undefined && "title" in entry ? [entry.title] : [],
      ),
    );
    expect(titles.at(-1)).toBe(title);
    const alternates = router.state.matches.flatMap((match) => match.links ?? []);
    expect(alternates.some((link) => link?.rel === "alternate" && link.hrefLang === "zh-CN")).toBe(
      true,
    );
  });
});
