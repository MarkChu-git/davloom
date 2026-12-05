import { resolve } from "node:path";
import { unstable_getMiniflareWorkerOptions, unstable_readConfig } from "wrangler";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { dashboardFetch, type Server } from "./servers";

const REPO_ROOT = resolve(import.meta.dirname, "../../../..");

/** The website's Wrangler config: no Worker code, only the static assets in `dist/client`. */
const SITE_CONFIG = resolve(REPO_ROOT, "apps/site/wrangler.jsonc");

/**
 * Serves the website's production build (`apps/site/dist/client`) in local workerd through
 * Miniflare, with the asset rules of `apps/site/wrangler.jsonc`: `/docs/x` from `docs/x.html`, the
 * 404 page for a path with no file, gzip as Cloudflare's edge does. Run
 * `bun run --filter @davloom/site build` first.
 */
export const startSiteServer = async (port = 0): Promise<Server> => {
  const config = unstable_readConfig({ config: SITE_CONFIG });
  const { workerOptions } = unstable_getMiniflareWorkerOptions(config);
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({
      ...workerOptions,
      modulesRules: undefined,
      modules: true,
      // An assets-only Worker has no code of its own; Cloudflare answers from the assets alone.
      script: "export default { fetch: () => new Response(null, { status: 404 }) };",
      host: "127.0.0.1",
      port,
    }),
  );
  const url = (await miniflare.ready).href.replace(/\/$/, "");
  return { url, fetch: dashboardFetch(url), stop: () => miniflare.dispose() };
};
