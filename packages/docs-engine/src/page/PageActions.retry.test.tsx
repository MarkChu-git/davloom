import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageActions } from "./PageActions";

// The rows of the menu load apart. Their first fetch fails here, as when a deploy has replaced the
// chunk or the network dropped, and the next one works.
const fetches = vi.hoisted(() => ({ failNext: true, count: 0 }));
vi.mock("./PageActionLinks", async (importOriginal) => {
  fetches.count += 1;
  if (fetches.failNext) {
    fetches.failNext = false;
    throw new Error("Failed to fetch dynamically imported module");
  }
  return importOriginal();
});

const assistants = { claude: "https://claude.example/?q=1", chatgpt: "https://chat.example/?q=1" };

afterEach(cleanup);

const press = async (button: HTMLElement) => {
  await act(async () => {
    fireEvent.click(button);
  });
};

describe("PageActions when the menu's code fails to load", () => {
  it("keeps the button working, shows plain links, and loads the menu on the next press", async () => {
    render(<PageActions markdown="x" viewHref="/hi.md" assistants={assistants} />);
    const button = screen.getByRole("button", { name: "Ask AI or view source" });
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");

    // First press: the fetch fails, and the menu still opens, with the same addresses as plain links
    // and a sentence that says what happened and what to do.
    await press(button);
    await screen.findByText(/The menu did not load completely/);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: /View page as Markdown/ }).getAttribute("href")).toBe(
      "/hi.md",
    );
    const plain = screen.getByRole("link", { name: /Ask Claude about this page/ });
    expect(plain.getAttribute("href")).toBe(assistants.claude);
    expect(plain.getAttribute("target")).toBe("_blank");
    expect(screen.getByRole("link", { name: /Ask ChatGPT about this page/ })).toBeDefined();

    // Closing and pressing again fetches the code once more, and the full menu opens.
    await press(button);
    await waitFor(() => expect(button.getAttribute("aria-expanded")).toBe("false"));
    await press(button);
    await waitFor(() => expect(screen.queryByText(/The menu did not load completely/)).toBeNull());
    const claude = await screen.findByRole("link", { name: "Ask Claude about this page" });
    expect(claude.getAttribute("href")).toBe(assistants.claude);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(fetches.count).toBe(2);
  });
});
