import { expect, test } from "./fixtures";
import { COPY, LOCALES, type Locale } from "./site";
import { requestSamples, SESSION_COOKIE } from "../../../../../apps/site/src/api/requests";
import { OPERATIONS, referencePath } from "../../../../../apps/site/src/api/spec";

// The example request of an operation in curl, JavaScript, Python and Go: a tab for each, the
// choice kept from one operation to the next, and a line that says what the examples read.

const byId = (id: string) => {
  const found = OPERATIONS.find((operation) => operation.id === id);
  if (found === undefined) throw new Error(`No operation ${id}`);
  return found;
};

const WRITE = byId("postKeys");
const PUBLIC = byId("getHealth");

/** The words that start the line under the examples, in each language. */
const NOTE: Record<Locale, RegExp> = {
  en: /^Each example reads the address of your instance/,
  "zh-CN": /^每个示例都从/,
};

for (const locale of LOCALES) {
  test.describe(`the example request in ${locale}`, () => {
    test("is on a tab for each language, the choice kept on the next operation", async ({
      page,
    }) => {
      await page.goto(referencePath(WRITE, locale));
      const samples = requestSamples(WRITE);
      const tab = (label: string) =>
        page.getByRole("tab", { name: label }).locator("visible=true").first();
      const panel = page.getByRole("tabpanel").locator("visible=true").first();
      for (const sample of samples) await expect(tab(sample.label)).toBeVisible();
      await expect(tab("curl")).toHaveAttribute("aria-selected", "true");
      await expect(panel).toContainText("curl -X POST");
      for (const sample of samples) {
        await tab(sample.label).click();
        await expect(tab(sample.label)).toHaveAttribute("aria-selected", "true");
        // The first line of the code, as the page shows it.
        await expect(panel).toContainText(sample.code.split("\n")[0] ?? "");
      }
      // Python on this page is Python on the next one.
      await tab("Python").click();
      await page.goto(referencePath(PUBLIC, locale));
      await expect(tab("Python")).toHaveAttribute("aria-selected", "true");
      await expect(panel).toContainText("requests.request(");
    });

    test("says what each example reads, and the cookie only where a sign-in is needed", async ({
      page,
    }) => {
      await page.goto(referencePath(WRITE, locale));
      const note = page.getByText(NOTE[locale]).locator("visible=true").first();
      await expect(note).toContainText("DAVLOOM_URL");
      await expect(note).toContainText(SESSION_COOKIE);
      await expect(note).toContainText("DAVLOOM_SESSION");
      // The line that says a sign-in is needed names the same cookie.
      const signIn = COPY[locale]["ref.session"].split(/[:：]/)[0] ?? "";
      await expect(page.getByRole("main").getByText(signIn)).toContainText(SESSION_COOKIE);
      await page.goto(referencePath(PUBLIC, locale));
      const publicNote = page.getByText(NOTE[locale]).locator("visible=true").first();
      await expect(publicNote).toContainText("DAVLOOM_URL");
      await expect(publicNote).not.toContainText("DAVLOOM_SESSION");
    });
  });
}
