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
const probe = () => {
  const c = document.querySelector("svg circle[mask]");
  const cs = getComputedStyle(c);
  return {
    dataTheme: document.documentElement.getAttribute("data-theme"),
    hydrated: document.documentElement.getAttribute("data-hydrated"),
    bodyBg: getComputedStyle(document.body).backgroundColor,
    glyphTransform: cs.transform,
    running: document
      .getAnimations()
      .filter(
        (a) => a.effect?.target === c || (a.effect?.target && c.contains && a.effect.target === c),
      ).length,
    cssTransitions: document
      .getAnimations()
      .filter((a) => a.constructor.name === "CSSTransition" && a.playState === "running")
      .map((a) => a.transitionProperty),
  };
};
for (const [label, blockJs] of [
  ["before hydration (scripts blocked)", true],
  ["after hydration", false],
]) {
  const ctx = await browser.newContext({
    colorScheme: "dark",
    viewport: { width: 1000, height: 700 },
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("davloom-appearance", "light");
    } catch {}
  });
  const page = await ctx.newPage();
  if (blockJs) await page.route(/\/assets\/.*\.js/, (r) => r.abort());
  const samples = [];
  await page.addInitScript(() => {
    window.__s = [];
    const t0 = performance.now();
    const iv = setInterval(() => {
      const c = document.querySelector("svg circle[mask]");
      if (!c) return;
      const h = document.documentElement.getAttribute("data-hydrated");
      window.__s.push([
        Math.round(performance.now() - t0),
        h,
        getComputedStyle(c).transform,
        document
          .getAnimations()
          .some((a) => a.constructor.name === "CSSTransition" && a.playState === "running"),
      ]);
    }, 16);
    setTimeout(() => clearInterval(iv), 4000);
  });
  await page.goto(base + "/docs/quickstart");
  await page.waitForTimeout(blockJs ? 800 : 2500);
  console.log(label, JSON.stringify(await page.evaluate(probe)));
  if (!blockJs) {
    const s = await page.evaluate(() => window.__s);
    const uniq = [];
    for (const r of s) {
      const k = r.slice(1).join("|");
      if (!uniq.length || uniq.at(-1).k !== k) uniq.push({ k, t: r[0] });
    }
    console.log(
      "glyph timeline (ms, hydrated, transform, transitionRunning):",
      uniq
        .slice(0, 12)
        .map((u) => u.t + " " + u.k)
        .join("\n   "),
    );
  }
  await ctx.close();
}
await browser.close();
server.stop();
