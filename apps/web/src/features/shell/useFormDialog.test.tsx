import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderPage } from "../../test/render";
import { nextFormKey, useFormDialog } from "./useFormDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// A form that saves slowly: Save holds the request until the test releases it, then closes the
// dialog it was shown in, as the Dashboard's forms do when their request ends.
type Release = () => void;

const Harness = ({ releases }: { releases: Release[] }) => {
  const dialog = useFormDialog(440);
  const [saved, setSaved] = useState<string[]>([]);
  const open = (name: string) =>
    dialog.show(
      (hide) => (
        <form
          key={nextFormKey()}
          aria-label={name}
          onSubmit={(event) => {
            event.preventDefault();
            void new Promise<void>((resolve) => releases.push(resolve)).then(() => {
              setSaved((current) => [...current, name]);
              hide();
            });
          }}
        >
          <p>{name} form</p>
          <button type="submit">Save {name}</button>
          <button type="button" onClick={() => hide()}>
            Cancel {name}
          </button>
        </form>
      ),
      name,
    );
  return (
    <>
      <button type="button" onClick={() => open("first")}>
        Open first
      </button>
      <button type="button" onClick={() => open("second")}>
        Open second
      </button>
      <output>saved: {saved.join(",")}</output>
      {dialog.element}
    </>
  );
};

describe("useFormDialog", () => {
  // formal/dashboard FormDialog, finding F5: a form that was cancelled while it saved closed the
  // next form's dialog when its request ended.
  it("closes only the form that asked: a cancelled form finishing leaves the next one open", async () => {
    const releases: Release[] = [];
    await renderPage(<Harness releases={releases} />);
    await userEvent.click(screen.getByRole("button", { name: "Open first" }));
    await userEvent.click(await screen.findByRole("button", { name: "Save first" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel first" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Open second" }));
    expect(await screen.findByText("second form")).toBeTruthy();
    releases[0]?.();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("saved: first"));
    expect(screen.getByRole("dialog", { name: "second" })).toBeTruthy();
    expect(screen.getByText("second form")).toBeTruthy();
  });

  it("closes the dialog when the form that is shown finishes", async () => {
    const releases: Release[] = [];
    await renderPage(<Harness releases={releases} />);
    await userEvent.click(screen.getByRole("button", { name: "Open first" }));
    await userEvent.click(await screen.findByRole("button", { name: "Save first" }));
    releases[0]?.();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes with its own Cancel", async () => {
    await renderPage(<Harness releases={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Open first" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel first" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
