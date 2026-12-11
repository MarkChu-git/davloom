import { createRouter } from "@tanstack/react-router";
import { watchingLeaveDuringMoves } from "./content/leaving";
import { loadForHydration } from "./content/load";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    // The browser runs no loader for the page it hydrates: what the page needs at once loads here.
    hydrate: () => loadForHydration(window.location.pathname),
  });
  if (typeof window !== "undefined") watchingLeaveDuringMoves(router);
  return router;
};
