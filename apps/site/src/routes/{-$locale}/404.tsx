import { createFileRoute } from "@tanstack/react-router";
import { NotFound } from "../../components/NotFound";

// The page Cloudflare serves, with the status 404, for an address with no file. It is a route so
// that it is prerendered in each language as 404.html and zh/404.html. It adds nothing to the
// head, and NotFound puts its title in once the page is running: a head that differed from the
// one the browser renders for an address that matches no route would not hydrate, and a page
// with the status 404 is kept by no search engine.
export const Route = createFileRoute("/{-$locale}/404")({
  component: NotFound,
});
