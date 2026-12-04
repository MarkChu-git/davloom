import { createFileRoute } from "@tanstack/react-router";
import { DocView } from "../../components/DocView";
import { titleOf } from "../../content/docs";
import { pageBySlug } from "../../content/nav";

const first = pageBySlug("");

export const Route = createFileRoute("/docs/")({
  head: () => ({
    meta:
      first === undefined
        ? []
        : [
            { title: `${titleOf(first)} | Davloom` },
            { name: "description", content: first.description },
          ],
  }),
  component: () => (first === undefined ? null : <DocView page={first} />),
});
