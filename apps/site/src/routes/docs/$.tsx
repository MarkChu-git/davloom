import { createFileRoute, notFound } from "@tanstack/react-router";
import { DocView } from "../../components/DocView";
import { titleOf } from "../../content/docs";
import { pageBySlug } from "../../content/nav";

export const Route = createFileRoute("/docs/$")({
  loader: ({ params }) => {
    const page = pageBySlug(params["_splat"] ?? "");
    if (page === undefined) throw notFound();
    return page;
  },
  head: ({ loaderData }) => ({
    meta:
      loaderData === undefined
        ? []
        : [
            { title: `${titleOf(loaderData)} | Davloom` },
            { name: "description", content: loaderData.description },
          ],
  }),
  component: () => <DocView page={Route.useLoaderData()} />,
});
