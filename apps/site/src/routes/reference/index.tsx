import { createFileRoute } from "@tanstack/react-router";
import { ReferenceIndex } from "../../components/ReferenceIndex";

export const Route = createFileRoute("/reference/")({
  head: () => ({
    meta: [
      { title: "API reference | Davloom" },
      {
        name: "description",
        content: "Every route of Davloom's management API: what it takes and what it answers.",
      },
    ],
  }),
  component: ReferenceIndex,
});
