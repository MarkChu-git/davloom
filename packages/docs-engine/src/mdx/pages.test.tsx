import { act, cleanup, render, screen } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMdxPages, type MdxComponentMap, type MdxModule } from "./pages";

afterEach(cleanup);

/** A compiled page: it draws the component its page names, from the components it is given. */
const module = (text: string): MdxModule => ({
  default: ({ components }) => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test's own map, which has a Note
    const Note = components?.["Note"] as (props: { children: ReactNode }) => ReactNode;
    return <Note>{text}</Note>;
  },
});
const components: MdxComponentMap = {
  Note: ({ children }: { children: ReactNode }) => <p>{children}</p>,
};

/** A loader that resolves when the test says so. */
const deferred = () => {
  const { promise, resolve, reject } = Promise.withResolvers<MdxModule>();
  return { load: vi.fn(() => promise), resolve, reject };
};

class Catch extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render = () => (this.state.failed ? <p>failed</p> : this.props.children);
}

describe("createMdxPages", () => {
  it.each([
    ["a file it was given", "content/a.mdx", true],
    ["a Markdown file", "content/a.md", false],
    ["a file it was not given", "content/b.mdx", false],
  ])("knows whether %s is an MDX page", (_, file, expected) => {
    const pages = createMdxPages({ "content/a.mdx": async () => module("A") });
    expect(pages.isMdx(file)).toBe(expected);
  });

  it("loads nothing for a file that is no MDX page", async () => {
    const loader = vi.fn(async () => module("A"));
    const pages = createMdxPages({ "content/a.mdx": loader });
    await pages.load("content/a.md");
    expect(loader).not.toHaveBeenCalled();
  });

  it("loads a page once, and draws it at once when it has loaded, as a prerender needs", async () => {
    const loader = vi.fn(async () => module("Loaded."));
    const pages = createMdxPages({ "content/a.mdx": loader });
    await pages.load("content/a.mdx");
    await pages.load("content/a.mdx");
    expect(loader).toHaveBeenCalledTimes(1);
    const html = renderToString(<pages.Page file="content/a.mdx" components={components} />);
    expect(html).toContain("<p>Loaded.</p>");
    expect(html).not.toContain("<template");
  });

  it("draws a page that has not loaded once its script has", async () => {
    const { load, resolve } = deferred();
    const pages = createMdxPages({ "content/a.mdx": load });
    await act(async () => {
      render(<pages.Page file="content/a.mdx" components={components} />);
    });
    expect(screen.queryByText("Later.")).toBeNull();
    await act(async () => resolve(module("Later.")));
    expect(await screen.findByText("Later.")).toBeTruthy();
  });

  it("lets an error boundary take a page whose script failed to load", async () => {
    const { load, reject } = deferred();
    const pages = createMdxPages({ "content/a.mdx": load });
    const loading = pages.load("content/a.mdx");
    reject(new Error("offline"));
    await expect(loading).rejects.toThrow("offline");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await act(async () => {
      render(
        <Catch>
          <pages.Page file="content/a.mdx" components={components} />
        </Catch>,
      );
    });
    error.mockRestore();
    expect(await screen.findByText("failed")).toBeTruthy();
  });

  it("refuses to draw a file it was not given", async () => {
    const pages = createMdxPages({});
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      render(
        <Catch>
          <pages.Page file="content/b.mdx" components={components} />
        </Catch>,
      );
      expect(await screen.findByText("failed")).toBeTruthy();
      expect(error.mock.calls.flat().join(" ")).toContain(
        "The documentation has no MDX file content/b.mdx",
      );
    } finally {
      error.mockRestore();
    }
  });
});
