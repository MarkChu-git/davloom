// Serves the website's production build on local workerd until the process gets SIGINT, SIGTERM or
// SIGHUP. Playwright starts it as the web server of its `site` projects.
// Usage: bun scripts/serve-site.ts <port>, after `bun run --filter @davloom/site build`.
import { startSiteServer } from "../http/site";

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port <= 0) {
  console.error("Usage: bun scripts/serve-site.ts <port>");
  process.exit(1);
}

const server = await startSiteServer(port);
console.log(`listening on ${server.url}`);
const stop = () => {
  void server.stop().finally(() => process.exit(0));
};
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, stop);
