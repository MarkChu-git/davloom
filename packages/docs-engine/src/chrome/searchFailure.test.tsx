import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAppearance } from "./appearance";
import { DocsShell } from "./DocsShell";
import { DocsChromeProvider, type DocsChromeHost } from "./host";

// The chunk of the search palette cannot be fetched, as after a deploy that replaced it.
vi.mock("./SearchPalette", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

afterEach(cleanup);

describe("a search palette that cannot be loaded", () => {
  it("leaves the page standing when the search is asked for", async () => {
    const load = vi.fn(() => Promise.resolve(() => []));
    const host: DocsChromeHost = {
      pathname: "/",
      navigate: vi.fn(),
      replaceUrl: vi.fn(),
      languages: [{ locale: "en", name: "English", href: "/" }],
      rememberLanguage: vi.fn(),
      search: { load },
      appearance: createAppearance("docs-search-failure"),
    };
    render(
      <DocsChromeProvider host={host}>
        <DocsShell brand={{ name: "Acme", href: "/", logo: null }} links={[]}>
          <h1>page</h1>
        </DocsShell>
      </DocsChromeProvider>,
    );
    await userEvent.setup().keyboard("/");
    await waitFor(() => expect(load).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toBeDefined());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Search docs" })).toBeDefined();
  });
});
