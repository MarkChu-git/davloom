import { createFileRoute, notFound } from "@tanstack/react-router";

// Every address in a language that no page has. The router's own not-found rendering of an address
// that matches no route is another page tree than the one a not-found raised by a route gives, and
// only the second hydrates the prerendered /404 that Cloudflare serves for it, so the address is
// matched here and refused as the pages of /docs and /reference refuse theirs.
export const Route = createFileRoute("/{-$locale}/$")({
  loader: () => {
    throw notFound();
  },
});
