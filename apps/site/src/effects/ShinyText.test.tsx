import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ShinyText, shineVars } from "./ShinyText";

afterEach(cleanup);

describe("shineVars", () => {
  it.each([
    [4, 120, 40, 0.8, { cycle: "4s", angle: "120deg", half: "26%" }],
    [0.05, 90, 40, 0, { cycle: "0.2s", angle: "90deg", half: "10%" }],
    [3, 120, 400, 1, { cycle: "3s", angle: "120deg", half: "50%" }],
    [3, 120, 1, 1, { cycle: "3s", angle: "120deg", half: "2%" }],
    [3, 120, 40, 7, { cycle: "3s", angle: "120deg", half: "30%" }],
    [3, 120, 40, -3, { cycle: "3s", angle: "120deg", half: "10%" }],
  ])("for %j seconds, %j°, %j%%, softness %j", (speed, angle, width, softness, expected) => {
    const vars = shineVars(speed, angle, width, softness);
    expect(vars["--shine-cycle"]).toBe(expected.cycle);
    expect(vars["--shine-angle"]).toBe(expected.angle);
    expect(vars["--shine-half"]).toBe(expected.half);
  });
});

describe("ShinyText", () => {
  it("keeps the text as real text, in a span by default", () => {
    render(<ShinyText>Free on Cloudflare</ShinyText>);
    const text = screen.getByText("Free on Cloudflare");
    expect(text.tagName).toBe("SPAN");
    expect(text.style.getPropertyValue("--shine-cycle")).toBe("4s");
  });

  it("renders the element it is told to", () => {
    render(<ShinyText as="p">Lead</ShinyText>);
    expect(screen.getByText("Lead").tagName).toBe("P");
  });

  it("sets no shine variables when disabled", () => {
    render(<ShinyText disabled>Plain</ShinyText>);
    expect(screen.getByText("Plain").getAttribute("style")).toBeNull();
  });

  it("accepts every option", () => {
    render(
      <ShinyText direction="right" pauseOnHover speed={2} angle={100} width={30} softness={0.5}>
        Options
      </ShinyText>,
    );
    expect(screen.getByText("Options").style.getPropertyValue("--shine-angle")).toBe("100deg");
  });
});
