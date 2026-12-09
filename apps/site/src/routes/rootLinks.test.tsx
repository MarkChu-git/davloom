import { Link } from "@astryxdesign/core/Link";
import { RouterContextProvider } from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { getRouter } from "../router";
import { setUpSite } from "../testing";
import { RouterLinks } from "./__root";

setUpSite();

describe("the links of the root route", () => {
  it("go to a page of the site through the router, also where no page chrome is above them", async () => {
    window.history.replaceState(null, "", "/");
    const router = getRouter();
    await router.load();
    render(
      <RouterContextProvider router={router}>
        <RouterLinks>
          <Link href="/docs">Read the documentation</Link>
        </RouterLinks>
      </RouterContextProvider>,
    );
    await userEvent.setup().click(screen.getByRole("link", { name: "Read the documentation" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/docs"));
  });
});
