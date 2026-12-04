import { createFileRoute, notFound } from "@tanstack/react-router";
import { operationBySlug } from "../../api/spec";
import { Endpoint } from "../../components/Endpoint";

export const Route = createFileRoute("/reference/$")({
  loader: ({ params }) => {
    const operation = operationBySlug(params["_splat"] ?? "");
    if (operation === undefined) throw notFound();
    return operation;
  },
  head: ({ loaderData }) => ({
    meta:
      loaderData === undefined
        ? []
        : [
            { title: `${loaderData.title} | API reference | Davloom` },
            {
              name: "description",
              content: `${loaderData.method} ${loaderData.path}: ${loaderData.summary}.`,
            },
          ],
  }),
  component: () => <Endpoint operation={Route.useLoaderData()} />,
});
