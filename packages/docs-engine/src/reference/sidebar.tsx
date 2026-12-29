import type { DocsNavSection } from "../chrome/nav";
import type { Operation, ReferenceHost } from "../openapi";
import { MethodToken } from "./MethodToken";

/**
 * The entries of a sidebar for the operations of an API: a titled section for each group, each
 * operation with its method after its title and the one being read marked. Plain data, so a host
 * puts its own entries, such as the overview, around them.
 */
export const operationSidebarEntries = (
  host: Pick<ReferenceHost, "reference" | "hrefOf" | "textOf" | "groupTitle">,
  current: Operation | undefined,
): DocsNavSection[] =>
  host.reference.groups.map((group) => ({
    title: host.groupTitle?.(group.title) ?? group.title,
    items: group.operations.map((operation) => ({
      label: (host.textOf?.(operation) ?? operation).title,
      href: host.hrefOf(operation),
      isCurrent: operation.slug === current?.slug,
      endContent: <MethodToken method={operation.method} />,
    })),
  }));
