import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { en, zhCN } from "../i18n/messages";
import { DocMarkdown } from "../markdown/DocMarkdown";
import { DEFAULT_SETTINGS } from "./config";
import { DocsMermaidProvider } from "./context";
import { drawDiagram } from "./draw";
import {
  drawnDiagram,
  forgetDiagrams,
  loadMermaidFor,
  rememberDiagram,
  type DocsMermaid,
  type MermaidApi,
} from "./host";
import { forgetDrawings } from "./MermaidClient";
import { MermaidView } from "./MermaidView";
import { diagramKey } from "./source";

afterEach(() => {
  cleanup();
  forgetDiagrams();
  forgetDrawings();
  document.body.innerHTML = "";
  delete document.documentElement.dataset["theme"];
});

/**
 * A Mermaid that draws a box in the primary color of the configuration it was given, and its text.
 * `shapes` draws a circle in the dark mode instead, so the two drawings cannot be merged.
 */
const fakeMermaid = (
  options: { fail?: unknown; shapes?: boolean; empty?: boolean; delay?: number } = {},
) => {
  let config: Record<string, unknown> = {};
  const calls: { id: string; dark: boolean }[] = [];
  const api: MermaidApi = {
    initialize: (next) => {
      config = next;
    },
    render: async (id, text) => {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the configuration mermaidConfig wrote
      const variables = config["themeVariables"] as { primaryColor: string; darkMode: boolean };
      calls.push({ id, dark: variables.darkMode });
      if (options.delay !== undefined) await new Promise((done) => setTimeout(done, options.delay));
      if (options.fail !== undefined) throw options.fail;
      if (options.empty === true) return { svg: "" };
      const shape =
        options.shapes === true && variables.darkMode
          ? `<circle fill="${variables.primaryColor}"/>`
          : `<rect fill="${variables.primaryColor}"/>`;
      return {
        svg: `<svg id="${id}" viewBox="0 0 320 40" onload="alert(1)">${shape}<text>${text.length}</text><script>alert(2)</script></svg>`,
      };
    },
  };
  return { api, calls };
};

/** A host whose diagrams and runtime are given, and which counts what it loaded. */
const hostOf = (
  options: {
    diagrams?: Record<string, string>;
    mermaid?: MermaidApi;
    runtimeFails?: boolean;
    loadFails?: boolean;
  } = {},
) => {
  const loaded = { diagrams: 0, runtime: 0, mermaid: 0 };
  const host: DocsMermaid = {
    diagrams: async () => {
      loaded.diagrams++;
      return { default: options.diagrams ?? {} };
    },
    runtime: async () => {
      loaded.runtime++;
      if (options.runtimeFails === true) throw new Error("offline");
      return {
        default: {
          settings: DEFAULT_SETTINGS,
          load: async () => {
            loaded.mermaid++;
            if (options.loadFails === true || options.mermaid === undefined) {
              throw new Error("offline");
            }
            return options.mermaid;
          },
        },
      };
    },
  };
  return { host, loaded };
};

/** The width a drawn diagram is kept at least, by the picture's name. */
const widthOf = (name: string) =>
  screen.getByRole("img", { name }).querySelector<HTMLElement>("[data-diagram-svg]")?.style
    .minWidth;

const SVG = '<svg viewBox="0 0 800 100"><rect style="fill:light-dark(#fff, #000)"></rect></svg>';
const FENCE = (source: string, info = "") => `\`\`\`mermaid${info}\n${source}\n\`\`\``;

/** Renders, and lets React settle what the render started, as Mermaid loads and draws. */
const show = async (node: React.ReactNode) => {
  await act(async () => {
    render(node);
    await new Promise((done) => setTimeout(done, 20));
  });
};

const page = (node: React.ReactNode, host?: DocsMermaid, locale = "en") => (
  <DocsEngineProvider locale={locale}>
    {host === undefined ? node : <DocsMermaidProvider value={host}>{node}</DocsMermaidProvider>}
  </DocsEngineProvider>
);

describe("loadMermaidFor", () => {
  it("loads nothing for a page without a diagram", async () => {
    const host = vi.fn(async () => hostOf().host);
    await loadMermaidFor("# Title\n\n```dot\ndigraph {}\n```", host);
    expect(host).not.toHaveBeenCalled();
  });

  it("keeps the diagrams the build drew for a page that has one", async () => {
    const { host, loaded } = hostOf({ diagrams: { "graph TD": SVG } });
    await loadMermaidFor(FENCE("graph TD"), async () => host);
    expect(loaded).toEqual({ diagrams: 1, runtime: 0, mermaid: 0 });
    expect(drawnDiagram("graph TD")).toBe(SVG);
    expect(drawnDiagram("graph LR")).toBeUndefined();
  });

  it.each([
    ["the host", async () => Promise.reject(new Error("no host"))],
    [
      "the diagrams",
      async (): Promise<DocsMermaid> => ({
        diagrams: () => Promise.reject(new Error("offline")),
        runtime: () => Promise.reject(new Error("offline")),
      }),
    ],
  ])("leaves the page to draw its diagrams when %s cannot be loaded", async (_name, host) => {
    await expect(loadMermaidFor(FENCE("graph TD"), host)).resolves.toBeUndefined();
    expect(drawnDiagram("graph TD")).toBeUndefined();
  });

  it("remembers and forgets a diagram", () => {
    rememberDiagram("a", SVG);
    expect(drawnDiagram("a")).toBe(SVG);
    forgetDiagrams();
    expect(drawnDiagram("a")).toBeUndefined();
  });
});

describe("drawDiagram", () => {
  it("draws both palettes, cleans them and makes one picture", async () => {
    const { api, calls } = fakeMermaid();
    const drawing = await drawDiagram(api, "graph TD", DEFAULT_SETTINGS);
    expect(calls).toEqual([
      { id: diagramKey("graph TD"), dark: false },
      { id: diagramKey("graph TD"), dark: true },
    ]);
    expect(drawing.svg).toContain("light-dark(#ffffff, #1e1e1e)");
    expect(drawing.svg).not.toContain("alert");
  });

  it("reads Mermaid's SVG in an inert document, never in the page's", async () => {
    const created = vi.spyOn(document, "createElement");
    const parsed = vi.spyOn(DOMParser.prototype, "parseFromString");
    const { api } = fakeMermaid();
    await drawDiagram(api, "graph TD", DEFAULT_SETTINGS);
    expect(created).not.toHaveBeenCalled();
    expect(parsed).toHaveBeenCalledTimes(2);
    expect(parsed.mock.calls.every(([, type]) => type === "text/html")).toBe(true);
    created.mockRestore();
    parsed.mockRestore();
  });

  it("gives each mode its own picture when the two cannot be merged", async () => {
    const { api } = fakeMermaid({ shapes: true });
    const drawing = await drawDiagram(api, "graph TD", DEFAULT_SETTINGS);
    expect(drawing.svg).toBeUndefined();
    expect("light" in drawing && drawing.light).toContain("<rect");
    expect("dark" in drawing && drawing.dark).toContain("<circle");
  });

  it("draws one diagram after the other, so each keeps its colors", async () => {
    const { api, calls } = fakeMermaid({ delay: 5 });
    const [first, second] = await Promise.all([
      drawDiagram(api, "graph TD", DEFAULT_SETTINGS),
      drawDiagram(api, "graph LR", DEFAULT_SETTINGS),
    ]);
    expect(calls.map((call) => call.id)).toEqual([
      diagramKey("graph TD"),
      diagramKey("graph TD"),
      diagramKey("graph LR"),
      diagramKey("graph LR"),
    ]);
    expect(first.svg).toContain("light-dark");
    expect(second.svg).toContain("light-dark");
  });

  it.each([
    ["Mermaid's error", { fail: new Error("Parse error on line 2") }, "Parse error on line 2"],
    ["an empty drawing", { empty: true }, "Mermaid drew nothing"],
  ])(
    "rejects with %s, and draws the next diagram all the same",
    async (_name, options, message) => {
      const broken = fakeMermaid(options);
      await expect(drawDiagram(broken.api, "graph TD", DEFAULT_SETTINGS)).rejects.toThrow(message);
      const { api } = fakeMermaid();
      await expect(drawDiagram(api, "graph TD", DEFAULT_SETTINGS)).resolves.toHaveProperty("svg");
    },
  );
});

describe("a diagram the build drew", () => {
  it.each([
    ["its title", "graph TD\naccTitle: From the text\nA-->B", "From the fence", "From the fence"],
    ["its accTitle", "graph TD\naccTitle: From the text\nA-->B", undefined, "From the text"],
    ["the word Diagram", "graph TD\nA-->B", undefined, "Diagram"],
  ])("is a picture named by %s", (_name, source, title, name) => {
    rememberDiagram(source, SVG);
    render(page(<MermaidView source={source} title={title} />, hostOf().host));
    const picture = screen.getByRole("img", { name });
    expect(picture.innerHTML).toContain("light-dark(#fff, #000)");
    expect(screen.getByRole("figure", { name })).toBeTruthy();
    // Its text describes it, and is folded under it.
    const described = document.getElementById(picture.getAttribute("aria-describedby") ?? "");
    expect(described?.textContent).toBe(source);
    expect(screen.getByText(en["mermaid.source"])).toBeTruthy();
    expect(picture.tabIndex).toBe(0);
  });

  it("is as wide as it was drawn, up to the limit, and scrolls beyond it", () => {
    rememberDiagram("a", '<svg viewBox="0 0 300 40"></svg>');
    rememberDiagram("b", '<svg viewBox="0 0 900 40"></svg>');
    rememberDiagram("c", "<svg></svg>");
    render(
      page(
        <>
          <MermaidView source="a" title="A" />
          <MermaidView source="b" title="B" />
          <MermaidView source="c" title="C" />
        </>,
        hostOf().host,
      ),
    );
    expect(widthOf("A")).toBe("300px");
    expect(widthOf("B")).toBe("600px");
    expect(widthOf("C")).toBe("");
  });

  it("is drawn even without a host, since it needs no Mermaid", () => {
    rememberDiagram("graph TD", SVG);
    render(page(<MermaidView source="graph TD" />));
    expect(screen.getByRole("img", { name: "Diagram" })).toBeTruthy();
  });

  it("is in the prerendered HTML, and the browser keeps it without loading anything", async () => {
    const source = "graph TD\naccTitle: Kept\nA-->B";
    rememberDiagram(source, SVG);
    const { host, loaded } = hostOf({ mermaid: fakeMermaid().api });
    const html = renderToString(page(<MermaidView source={source} />, host));
    expect(html).toContain('data-diagram="' + diagramKey(source) + '"');
    expect(html).toContain("light-dark(#fff, #000)");

    // The browser has not loaded the diagrams: it hydrates what the page holds.
    forgetDiagrams();
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = html;
    const problems: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, page(<MermaidView source={source} />, host), {
        onRecoverableError: (error) => problems.push(error),
      });
    });
    expect(problems).toEqual([]);
    expect(container.innerHTML).toBe(html);
    expect(loaded).toEqual({ diagrams: 0, runtime: 0, mermaid: 0 });
  });
});

describe("a diagram the build did not draw", () => {
  it("is shown as code when the host gives no Mermaid", () => {
    render(page(<MermaidView source="graph TD" title="Flow" />));
    expect(screen.queryByRole("img")).toBeNull();
    expect(document.querySelector("pre")?.textContent).toContain("graph TD");
  });

  it("renders on a server, which has no document", () => {
    vi.stubGlobal("document", undefined);
    try {
      const html = renderToString(page(<MermaidView source="graph TD" />, hostOf().host));
      expect(html).toContain('role="status"');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says on the server that the browser draws it", () => {
    const html = renderToString(page(<MermaidView source="graph TD" />, hostOf().host));
    expect(html).toContain('role="status"');
    expect(html).toContain(en["mermaid.loading"].replaceAll("'", "&#x27;"));
    expect(html).toContain("graph TD");
  });

  it.each([
    ["en", en],
    ["zh-CN", zhCN],
  ] as const)("is drawn in the reader's browser, in %s", async (locale, messages) => {
    const { host, loaded } = hostOf({ mermaid: fakeMermaid().api });
    await show(page(<MermaidView source="graph TD" />, host, locale));
    expect(await screen.findByRole("img", { name: messages["diagram.name"] })).toBeTruthy();
    expect(screen.getByRole("img").innerHTML).toContain("light-dark(#ffffff, #1e1e1e)");
    expect(screen.getByRole("img").innerHTML).not.toContain("alert");
    expect(loaded).toMatchObject({ runtime: 1, mermaid: 1 });
    // Kept for the next page that shows it.
    expect(drawnDiagram("graph TD")).toContain("light-dark");
  });

  it("loads Mermaid once for every diagram of the page", async () => {
    const { host, loaded } = hostOf({ mermaid: fakeMermaid().api });
    await show(
      page(
        <>
          <MermaidView source="graph TD" title="One" />
          <MermaidView source="graph LR" title="Two" />
        </>,
        host,
      ),
    );
    expect(await screen.findByRole("img", { name: "One" })).toBeTruthy();
    expect(await screen.findByRole("img", { name: "Two" })).toBeTruthy();
    expect(loaded).toMatchObject({ runtime: 1, mermaid: 1 });
  });

  it("follows the page's mode when each mode has its own picture", async () => {
    const { host } = hostOf({ mermaid: fakeMermaid({ shapes: true }).api });
    const media = vi.spyOn(window, "matchMedia");
    await show(page(<MermaidView source="graph TD" />, host));
    const picture = await screen.findByRole("img");
    expect(picture.innerHTML).toContain("<rect");
    await act(async () => {
      document.documentElement.dataset["theme"] = "dark";
      await new Promise((done) => setTimeout(done, 0));
    });
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<circle"));
    await act(async () => {
      document.documentElement.dataset["theme"] = "light";
      await new Promise((done) => setTimeout(done, 0));
    });
    await waitFor(() => expect(screen.getByRole("img").innerHTML).toContain("<rect"));
    media.mockRestore();
  });

  it("takes the system's mode when the reader chose none", async () => {
    const media = vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      matches: query.includes("dark"),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }));
    const { host } = hostOf({ mermaid: fakeMermaid({ shapes: true }).api });
    await show(page(<MermaidView source="graph TD" />, host));
    expect((await screen.findByRole("img")).innerHTML).toContain("<circle");
    media.mockRestore();
  });

  it.each([
    ["en", en, new Error("Parse error on line 2:\nA-->"), "Parse error on line 2:\nA-->"],
    ["zh-CN", zhCN, "Lexical error", "Lexical error"],
  ] as const)(
    "says in %s that its text has a mistake, with Mermaid's words",
    async (locale, messages, error, detail) => {
      const { host } = hostOf({ mermaid: fakeMermaid({ fail: error }).api });
      await show(page(<MermaidView source={"graph TD\nA-->"} />, host, locale));
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain(messages["mermaid.failed"]);
      expect(alert.querySelector("pre")?.textContent).toBe(detail);
      expect(screen.getByRole("figure").textContent).toContain("graph TD\nA-->");
    },
  );

  it("says that the text has a mistake when Mermaid throws something that is not an error", async () => {
    const { host } = hostOf({ mermaid: fakeMermaid({ fail: 42 }).api });
    await show(page(<MermaidView source="graph TD" />, host));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(en["mermaid.failed"]);
    expect(alert.querySelector("pre")).toBeNull();
  });

  it.each([
    ["the runtime", { runtimeFails: true }],
    ["Mermaid", { loadFails: true }],
  ])("says what to do when %s cannot be loaded", async (_name, options) => {
    const { host } = hostOf(options);
    await show(page(<MermaidView source="graph TD" />, host, "zh-CN"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(zhCN["mermaid.unavailable"]);
    expect(screen.getByText(zhCN["mermaid.source"])).toBeTruthy();
  });
});

describe("a mermaid fence in a page", () => {
  it.each([
    ["alone", FENCE("graph TD\naccTitle: Alone\nA-->B")],
    ["with a title", FENCE("graph TD\nA-->B", ' title="Alone"')],
    ["in a callout", `:::tip\n${FENCE("graph TD\naccTitle: Alone\nA-->B")}\n:::`],
  ])("is a diagram, %s", (_name, markdown) => {
    for (const source of ["graph TD\naccTitle: Alone\nA-->B", "graph TD\nA-->B"]) {
      rememberDiagram(source, SVG);
    }
    render(page(<DocMarkdown source={markdown} />, hostOf().host));
    expect(screen.getByRole("img", { name: "Alone" })).toBeTruthy();
  });

  it("stays code beside a DOT diagram when the host has no Mermaid", () => {
    render(
      page(
        <DocMarkdown source={`${FENCE("graph TD")}\n\n\`\`\`dot\ndigraph { a -> b }\n\`\`\``} />,
      ),
    );
    expect(screen.getAllByRole("figure")).toHaveLength(1);
    expect(document.body.textContent).toContain("graph TD");
  });
});
