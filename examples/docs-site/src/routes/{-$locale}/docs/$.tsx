import { loadMathFor, mathLinks } from "@davloom/docs-engine/math";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { content } from "../../../content";
import { Page } from "../../../Page";
import { head, nav } from "../../../site";

export const Route = createFileRoute("/{-$locale}/docs/$")({
  loader: async ({ params, context }) => {
    const page = nav.pageBySlug(params._splat ?? "");
    if (page === undefined) throw notFound();
    await loadMathFor(content.sourceOf(page, context.locale));
    return page;
  },
  head: ({ loaderData: page, match: { context } }) => {
    if (page === undefined) return {};
    const path = nav.basePath(page);
    const { label: title, description } = nav.pageText(page, context.locale);
    return {
      meta: head.pageMeta({ title, description, path }, context.locale),
      links: [
        ...head.languageLinks(path, context.locale),
        ...mathLinks(content.sourceOf(page, context.locale)),
      ],
    };
  },
  component: () => <Page page={Route.useLoaderData()} locale={Route.useRouteContext().locale} />,
});
