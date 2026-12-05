import { describe, expect, it } from "vitest";
import { setUpSite } from "./testing";

setUpSite();

describe("the test setup of the site", () => {
  it("cancels an animation without an unhandled rejection of its `finished`", async () => {
    const animation = document.createElement("div").animate([{ opacity: 0 }, { opacity: 1 }], 100);
    animation.cancel();
    await expect(animation.finished).rejects.toBeDefined();
  });
});
