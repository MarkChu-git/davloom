import { RouterProvider, isNotFound } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPERATIONS, referencePath } from "../api/spec";
import { sourceOf, titleOf } from "../content/docs";
import { DOC_PAGES, docPath, headingsOf, neighbours, pageBySlug } from "../content/nav";
import { languageLinks } from "../i18n/head";
import { LANGUAGE_STORAGE_KEY } from "../i18n/locale";
import { operationText, pageText } from "../i18n/messages/content";
import { zhCN } from "../i18n/messages/zh-CN";
import { getRouter } from "../router";

// See routes.test.tsx: a canceled animation's `finished` promise rejects, and happy-dom leaves the
// rejection unhandled.
// oxlint-disable-next-line typescript/unbound-method -- called below with the animation as `this`
const cancelAnimation = Animation.prototype.cancel;
function cancelHandled(this: Animation): void {
  this.finished.catch(() => undefined);
  cancelAnimation.call(this);
}

beforeEach(() => {
  Animation.prototype.cancel = cancelHandled;
  vi.stubEnv("DEV", false);
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const openSite = async (href: string) => {
  window.history.replaceState(null, "", href);
  const router = getRouter();
  await router.load();
  render(<RouterProvider router={router} />);
  return router;
};

/** The anchor of a Chinese heading: the renderer keeps no Chinese letters, so it is "section-n". */
const chineseAnchor = (slug: string, text: string): string => {
  const page = pageBySlug(slug);
  const id =
    page === undefined
      ? undefined
      : headingsOf(sourceOf(page, "zh-CN")).find((heading) => heading.text === text)?.id;
  expect(id, `${text} on ${slug}`).toMatch(/^section(-\d+)?$/);
  return id ?? "";
};

describe("the landing page in Chinese", () => {
  it("is in Chinese, and links the Chinese pages", async () => {
    await openSite("/zh");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("WebDAV 网盘");
    const start = screen.getAllByRole("link", { name: "快速开始" });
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
      expect(screen.getByText(zhCN["doc.onThisPage"])).toBeDefined();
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
    expect(screen.getByText(/需要会话/)).toBeDefined();
    expect(screen.getByRole("link", { name: "身份验证" }).getAttribute("href")).toBe(
      "/zh/reference#authentication",
    );
    expect(screen.getByRole("link", { name: "管理 API" }).getAttribute("href")).toBe(
      `/zh/docs/api#${chineseAnchor("api", "错误")}`,
    );
    cleanup();
    await openSite("/zh/reference/get-health");
    expect(screen.getByText("无需会话。")).toBeDefined();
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
    await user.click(screen.getByRole("button", { name: "Language" }));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["English", "简体中文"]);
    expect(items.map((item) => item.getAttribute("href"))).toEqual([
      "/docs/quickstart",
      "/zh/docs/quickstart",
    ]);
  });

  it("goes to the same page in the other language and remembers the choice", async () => {
    const router = await openSite("/docs/deployment/docker");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Language" }));
    // A click on a row of the menu, as a keyboard's Enter makes one.
    fireEvent.click(await screen.findByRole("menuitem", { name: "简体中文" }));
    await waitFor(() => expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("zh-CN"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/zh/docs/deployment/docker"));
    await waitFor(() => expect(screen.getByRole("button", { name: "语言" })).toBeDefined());
    await user.click(screen.getByRole("button", { name: "语言" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "English" }));
    await waitFor(() => expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/docs/deployment/docker"));
  });

  it("goes from the landing page to the other landing page", async () => {
    await openSite("/zh");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "语言" }));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.getAttribute("href"))).toEqual(["/", "/zh"]);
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
    expect(hrefs("API")).toContain("/zh/reference");
    expect(hrefs("快速开始")).toContain("/zh/docs/quickstart");
    expect(screen.getAllByRole("link", { name: /Davloom/ })[0]?.getAttribute("href")).toBe("/zh");
    expect(screen.getByRole("button", { name: "切换颜色模式" })).toBeDefined();
    expect(screen.getByRole("button", { name: "搜索" })).toBeDefined();
    expect(screen.getByRole("button", { name: "打开导航" })).toBeDefined();
  });

  it("searches the Chinese pages, and finds a heading by Chinese words", async () => {
    const router = await openSite("/zh/docs");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "搜索" }));
    const input = await screen.findByRole("combobox");
    await user.type(input, "反向代理");
    await user.click(await screen.findByText("放在反向代理之后"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/zh/docs/deployment/docker"));
    expect(router.state.location.hash).toBe(chineseAnchor("deployment/docker", "放在反向代理之后"));
  });

  it("has nothing to show for words that match nothing", async () => {
    await openSite("/zh/docs");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "搜索" }));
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
    ["/zh/docs/quickstart", "快速开始 | Davloom"],
    ["/docs/quickstart", "Quickstart | Davloom"],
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
