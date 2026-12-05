import { chromium } from "/home/user/davloom/node_modules/.bun/playwright-core@1.65.1/node_modules/playwright-core/index.mjs";
import fs from "node:fs";
const mode = process.argv[2];
const browser = await chromium.launch({
  executablePath: "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome",
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
  ],
});
const page = await browser.newPage({ viewport: { width: 500, height: 400 } });
await page.goto(
  "file:///tmp/claude-0/s/783978748665/scratchpad/site-flicker/page.html?mode=" + mode,
);
await page.waitForFunction("window.__ready");
const cdp = await page.context().newCDPSession(page);
const frames = [];
cdp.on("Page.screencastFrame", async (f) => {
  frames.push(f.data);
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId });
});
await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
await page.waitForTimeout(3000);
await cdp.send("Page.stopScreencast");
fs.mkdirSync("frames-" + mode, { recursive: true });
frames.forEach((d, i) =>
  fs.writeFileSync(`frames-${mode}/${String(i).padStart(4, "0")}.png`, Buffer.from(d, "base64")),
);
console.log(
  mode,
  "frames",
  frames.length,
  "gl:",
  await page.evaluate(() => !!document.querySelector("canvas").getContext("webgl2")),
);
await browser.close();
