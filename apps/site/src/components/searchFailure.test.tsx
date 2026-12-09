import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { openSite, setUpSite } from "../testing";

// The chunk that holds the search's index cannot be fetched, as after a deploy that replaced it.
vi.mock("../content/searchFind", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

setUpSite();

describe("a search that cannot be loaded", () => {
  it("leaves the page standing when the search is asked for", async () => {
    await openSite("/");
    const user = userEvent.setup();
    await user.keyboard("/");
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toBeDefined());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Search docs" })).toBeDefined();
  });
});
