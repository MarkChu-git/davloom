import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DocCode } from "./DocCode";

afterEach(cleanup);

describe("a fenced code block of the documentation", () => {
  it.each(["bash", "sh", "toml", "text", undefined])(
    "keeps its lines whole for a fence of %s, so a phone scrolls it sideways",
    (language) => {
      const code = "first line\n  ▼        ▼\nlast line";
      const { container } = render(<DocCode code={code} language={language} />);
      const block = container.querySelector("pre");
      if (block === null) throw new Error("no code block");
      expect(block.textContent).toContain("▼        ▼");
      expect(getComputedStyle(block).whiteSpace).not.toBe("pre-wrap");
    },
  );
});
