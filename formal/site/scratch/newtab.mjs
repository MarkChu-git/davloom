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
async function run(label, init, action) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, locale: "en-US" });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  await page.goto(base + "/docs/quickstart");
  await page.waitForSelector("html[data-hydrated]");
  await page.getByRole("button", { name: /language/i }).click();
  const item = page.getByRole("menuitem", { name: "简体中文" });
  console.log(label, "item href:", await item.getAttribute("href"));
  const [popup] = await Promise.all([ctx.waitForEvent("page"), action(item)]);
  await popup.waitForLoadState("load");
  await popup.waitForTimeout(800);
  console.log(
    label,
    "-> new tab URL:",
    new URL(popup.url()).pathname,
    "| stored:",
    await popup.evaluate(() => localStorage.getItem("davloom-site-language")),
  );
  await ctx.close();
}
await run(
  "stored=en, ctrl-click",
  () => {
    localStorage.setItem("davloom-site-language", "en");
  },
  (item) => item.click({ modifiers: ["Control"] }),
);
await run(
  "stored=en, middle-click",
  () => {
    localStorage.setItem("davloom-site-language", "en");
  },
  (item) => item.click({ button: "middle" }),
);
await browser.close();
server.stop();
