import { DocsOperation } from "@davloom/docs-engine/reference";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { Frame } from "../../../Frame";
import { head, reference, referenceHost, site } from "../../../site";

const Operation = () => {
  const { locale } = Route.useRouteContext();
  const operation = reference.operationBySlug(Route.useLoaderData().slug);
  if (operation === undefined) return null;
  const host = referenceHost(locale);
  return (
    <Frame operation={operation} locale={locale}>
      <DocsOperation
        host={host}
        operation={operation}
        pageUrl={`${site.origin}${host.hrefOf(operation)}`}
      />
    </Frame>
  );
};

export const Route = createFileRoute("/{-$locale}/api/$")({
  loader: ({ params }) => {
    const operation = reference.operationBySlug(params._splat ?? "");
    if (operation === undefined) throw notFound();
    return { slug: operation.slug, title: operation.title };
  },
  head: ({ loaderData, match: { context } }) => {
    if (loaderData === undefined) return {};
    const { slug, title } = loaderData;
    const path = `/api/${slug}`;
    return {
      meta: head.pageMeta({ title, description: title, path }, context.locale),
      links: head.languageLinks(path, context.locale),
    };
  },
  component: Operation,
});
