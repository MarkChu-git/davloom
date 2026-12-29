import { loadMathFor, mathLinks } from "@davloom/docs-engine/math";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { content } from "../../content";
import { Page } from "../../Page";
import { head, nav } from "../../site";

export const Route = createFileRoute("/docs/$")({
  loader: async ({ params }) => {
    const page = nav.pageBySlug(params._splat ?? "");
    if (page === undefined) throw notFound();
    await loadMathFor(content.sourceOf(page, "en"));
    return page;
  },
  head: ({ loaderData: page }) =>
    page === undefined
      ? {}
      : {
          meta: head.pageMeta(
            { title: page.label, description: page.description, path: nav.basePath(page) },
            "en",
          ),
          links: mathLinks(content.sourceOf(page, "en")),
        },
  component: () => <Page page={Route.useLoaderData()} />,
});
