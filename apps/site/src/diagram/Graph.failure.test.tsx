import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./layout")>()),
  layoutGraph: () => {
    throw new Error("the layout broke");
  },
}));

const { Graph } = await import("./Graph");

afterEach(() => vi.restoreAllMocks());

describe("a diagram whose layout fails for a reason that is not the source", () => {
  it("fails loudly instead of showing it as a mistake of the author", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Graph source="digraph { a }" />)).toThrow("the layout broke");
  });

  it("still shows a mistake of the source, which is found before the layout", () => {
    const { getByRole } = render(<Graph source="digraph {" />);
    expect(getByRole("alert").textContent).toContain("Expected '}'");
  });
});
