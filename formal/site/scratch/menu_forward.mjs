import { chromium } from "/home/user/davloom/node_modules/.bun/playwright-core@1.65.1/node_modules/playwright-core/index.mjs";
import fs from "node:fs";
import path from "node:path";
const root = "/home/user/davloom/apps/site/dist/client";
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".png": "image/png",
  ".txt": "text/plain",
};
const server = Bun.serve({
  port: 0,
  fetch(req) {
    let p = new URL(req.url).pathname;
    let f = path.join(root, p === "/" ? "index.html" : p);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, p + ".html");
    if (!fs.existsSync(f)) return new Response("nf", { status: 404 });
    return new Response(Bun.file(f), {
      headers: { "content-type": types[path.extname(f)] ?? "application/octet-stream" },
    });
  },
});
const base = `http://localhost:${server.port}`;
const browser = await chromium.launch({
  executablePath: "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome",
  args: ["--no-sandbox"],
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true });
const page = await ctx.newPage();
await page.goto(base + "/docs/quickstart");
await page.waitForSelector("html[data-hydrated]");
const state = async (l) =>
  console.log(
    l.padEnd(34),
    new URL(page.url()).pathname.padEnd(22),
    "menu button aria-expanded =",
    await page
      .locator("button[aria-label='Open navigation'], button[aria-label='Close navigation']")
      .first()
      .getAttribute("aria-expanded"),
    "| panel visible:",
    await page
      .getByRole("dialog", { name: "Menu" })
      .isVisible()
      .catch(() => "?"),
  );
await state("loaded on A=/docs/quickstart");
await page.getByRole("button", { name: "Open navigation" }).tap();
await page.waitForTimeout(400);
await page.getByRole("dialog").getByRole("link", { name: "Connect a client" }).first().tap();
await page.waitForURL("**/docs/connect");
await page.waitForTimeout(500);
await state("link to B=/docs/connect");
await page.getByRole("button", { name: "Open navigation" }).tap();
await page.waitForTimeout(500);
await state("menu opened on B");
await page.goBack();
await page.waitForURL("**/docs/quickstart");
await page.waitForTimeout(600);
await state("browser Back to A (menu was open on B)");
await page.goForward();
await page.waitForURL("**/docs/connect");
await page.waitForTimeout(800);
await state("browser Forward to B");
console.log(
  "window marker survived (no document reload):",
  await page.evaluate(() => window.__m ?? null),
  "| same menu button DOM node:",
  await page.evaluate(
    () => document.querySelector("button[aria-label='Open navigation']")?.__tag ?? "NEW NODE",
  ),
);
console.log("dialogs on page:", await page.getByRole("dialog").count());
await browser.close();
server.stop();
