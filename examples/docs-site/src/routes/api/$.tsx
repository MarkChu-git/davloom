import { DocsOperation } from "@davloom/docs-engine/reference";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { Frame } from "../../Frame";
import { head, reference, referenceHost, site } from "../../site";

const Operation = () => {
  const { slug } = Route.useLoaderData();
  const operation = reference.operationBySlug(slug);
  if (operation === undefined) return null;
  return (
    <Frame operation={operation}>
      <DocsOperation
        host={referenceHost}
        operation={operation}
        pageUrl={`${site.origin}${referenceHost.hrefOf(operation)}`}
      />
    </Frame>
  );
};

export const Route = createFileRoute("/api/$")({
  loader: ({ params }) => {
    const operation = reference.operationBySlug(params._splat ?? "");
    if (operation === undefined) throw notFound();
    return { slug: operation.slug, title: operation.title };
  },
  head: ({ loaderData }) =>
    loaderData === undefined
      ? {}
      : {
          meta: head.pageMeta(
            {
              title: loaderData.title,
              description: loaderData.title,
              path: `/api/${loaderData.slug}`,
            },
            "en",
          ),
        },
  component: Operation,
});
