import { LinkProvider } from "@astryxdesign/core/Link";
import { act, fireEvent } from "@testing-library/react";
import { lazy, type ReactNode } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DocsEngineProvider } from "../i18n/context";
import { createAppearance } from "./appearance";
import { DocsLink } from "./DocsLink";
import { DocsShell } from "./DocsShell";
import { DocsChromeProvider, type DocsChromeHost } from "./host";
import type { DocsNavigation } from "./nav";

// A prerendered page whose sidebar footer is code that loads apart (a lazy component): the shell
// hydrates the footer after the frame, and a change to the frame meanwhile must leave the footer
// the reader already sees on the page.

const host: DocsChromeHost = {
  pathname: "/guide/start",
  navigate: vi.fn(),
  replaceUrl: vi.fn(),
  languages: [{ locale: "en", name: "English", href: "/guide/start" }],
  rememberLanguage: vi.fn(),
  search: { load: () => new Promise(() => undefined) },
  appearance: createAppearance("docs-hydration-test"),
};

const Footer = () => <p>Footer of the sidebar</p>;

const page = (footer: ReactNode) => {
  const navigation: DocsNavigation = {
    label: "Guide pages",
    entries: [{ label: "Start", href: "/guide/start", isCurrent: true }],
    footer,
  };
  return (
    <DocsEngineProvider locale="en">
      <DocsChromeProvider host={host}>
        <LinkProvider component={DocsLink}>
          <DocsShell
            brand={{ name: "Acme", href: "/", logo: null }}
            links={[]}
            navigation={navigation}
          >
            <p>page</p>
          </DocsShell>
        </LinkProvider>
      </DocsChromeProvider>
    </DocsEngineProvider>
  );
};

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = "";
});

describe("a sidebar footer whose code is still loading when the page hydrates", () => {
  it("stays on the page while the frame changes, and hydrates when its code arrives", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(page(<Footer />));
    document.body.append(container);
    const shown = () => container.textContent?.includes("Footer of the sidebar") ?? false;
    expect(shown()).toBe(true);
    const code = Promise.withResolvers<{ default: typeof Footer }>();
    const Late = lazy(() => code.promise);
    const footer = <Late />;
    await act(async () => {
      root = hydrateRoot(container, page(footer), { onRecoverableError: () => undefined });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(shown()).toBe(true);
    // The frame changes before the footer's code has come: the search opens from its keys.
    await act(async () => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(shown()).toBe(true);
    // The host draws the page again, as a move to another page does, with the same footer.
    await act(async () => {
      root?.render(page(footer));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(shown()).toBe(true);
    await act(async () => {
      code.resolve({ default: Footer });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(shown()).toBe(true);
  });
});
