import { Heading } from "@astryxdesign/core/Heading";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useId } from "react";
import { useEngineT } from "../i18n/context";
import { neighboursOf, type DocsGraph, type DocsGraphNode } from "./graph";

// The links of the graph as lists a keyboard, a screen reader and a browser with no script can use:
// what a page links to and what links to it. They are the same links the map draws, so the map is
// never the only way to them.

const styles = stylex.create({
  block: {
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colorVars["--color-border"],
    paddingBlockStart: spacingVars["--spacing-5"],
  },
});

/** The pages of one direction, as links with their sentence, or a sentence that says there are none. */
const Direction = ({
  title,
  empty,
  nodes,
  level,
  described,
}: {
  title: string;
  empty: string;
  nodes: readonly DocsGraphNode[];
  level: 3 | 4;
  described: boolean;
}) => {
  const id = useId();
  return (
    <VStack gap={1}>
      <Heading level={level} id={id}>
        {title}
      </Heading>
      {nodes.length === 0 ? (
        <Text color="secondary">{empty}</Text>
      ) : (
        <List edge="flush" density="compact" aria-labelledby={id}>
          {nodes.map((node) => (
            <ListItem
              key={node.id}
              label={node.label}
              description={described ? node.description : undefined}
              href={node.href}
            />
          ))}
        </List>
      )}
    </VStack>
  );
};

/**
 * What one page links to and what links to it, under headings of `level`; each linked page with its
 * sentence when `described`.
 */
const PageLinkLists = ({
  graph,
  page,
  level,
  described,
}: {
  graph: DocsGraph;
  /** The page's id: its file. */
  page: string;
  level: 3 | 4;
  described: boolean;
}) => {
  const t = useEngineT();
  const { outgoing, incoming } = neighboursOf(graph, page);
  return (
    <>
      <Direction
        title={t("graph.outgoing")}
        empty={t("graph.outgoingNone")}
        nodes={outgoing}
        level={level}
        described={described}
      />
      <Direction
        title={t("graph.incoming")}
        empty={t("graph.incomingNone")}
        nodes={incoming}
        level={level}
        described={described}
      />
    </>
  );
};

/**
 * The block under a page's text: the pages it links to, the pages that link to it, and, when the
 * host shows a map of every page, a link to it.
 */
export const DocsPageLinks = ({
  graph,
  page,
  graphHref,
}: {
  graph: DocsGraph;
  /** The page's id in the graph: its file. */
  page: string;
  /** Where the host shows the map of every page (`DocsGraphView`), if it does. */
  graphHref?: string;
}) => {
  const t = useEngineT();
  const id = useId();
  return (
    <VStack as="section" gap={4} aria-labelledby={id} xstyle={styles.block} data-page-links="">
      <Heading level={2} id={id}>
        {t("graph.pageLinks")}
      </Heading>
      <PageLinkLists graph={graph} page={page} level={3} described />
      {graphHref === undefined ? null : <Link href={graphHref}>{t("graph.seeAll")}</Link>}
    </VStack>
  );
};

/**
 * Every page of the graph under a heading of its own, with what it links to and what links to it:
 * the map of `DocsGraphView` as text, and all of it a reader with no script gets.
 */
export const DocsGraphIndex = ({ graph }: { graph: DocsGraph }) => {
  const t = useEngineT();
  const id = useId();
  return (
    <VStack as="section" gap={6} aria-labelledby={id} data-graph-index="">
      <Heading level={2} id={id}>
        {t("graph.allPages")}
      </Heading>
      {graph.nodes.map((node) => (
        <VStack
          key={node.id}
          as="article"
          gap={3}
          aria-label={node.label}
          data-graph-page={node.id}
        >
          <Heading level={3}>
            <Link href={node.href} type="inherit" hasUnderline>
              {node.label}
            </Link>
          </Heading>
          <PageLinkLists graph={graph} page={node.id} level={4} described={false} />
        </VStack>
      ))}
    </VStack>
  );
};
