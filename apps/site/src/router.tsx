import { createRouter } from "@tanstack/react-router";
import { loadForHydration } from "./content/load";
import { routeTree } from "./routeTree.gen";

export const getRouter = () =>
  createRouter({
    routeTree,
    scrollRestoration: true,
    // The browser runs no loader for the page it hydrates: what the page needs at once loads here.
    hydrate: () => loadForHydration(window.location.pathname),
  });
