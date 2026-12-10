import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Suspense, lazy, useState, useSyncExternalStore, type ComponentType } from "react";
import { useEngineT } from "../i18n/context";
import type { DocsGraph } from "./graph";

const styles = stylex.create({
  frame: {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    borderRadius: radiusVars["--radius-element"],
    backgroundColor: colorVars["--color-background-card"],
    padding: spacingVars["--spacing-3"],
    boxSizing: "border-box",
    width: "100%",
  },
  // The room the map and the line under it take, kept while it loads, so nothing below it moves
  // when it arrives: WIDE_HEIGHT and NARROW_HEIGHT of size.ts, and STATUS_ROOM, written out
  // because StyleX reads only literal values here.
  placeholder: {
    justifyContent: "center",
    alignItems: "center",
    textAlign: "center",
    paddingInline: spacingVars["--spacing-4"],
    minHeight: {
      default: "calc(440px + 3.25rem)",
      "@media (max-width: 40rem)": "calc(600px + 3.25rem)",
    },
  },
});

/** What draws the map: the chart, loaded apart, or what a test gives in its place. */
export type GraphChartComponent = ComponentType<{ graph: DocsGraph }>;

const Message = ({ text }: { text: string }) => (
  <VStack xstyle={styles.placeholder}>
    <Text type="supporting" color="secondary">
      {text}
    </Text>
  </VStack>
);

const Unavailable = () => <Message text={useEngineT()("graph.failed")} />;

/** Gives the component a map that mounts now draws with. */
export type GraphChartLoader = () => GraphChartComponent;

/**
 * The chart's code, loaded the first time a map is shown. A chunk that cannot be fetched, because a
 * deploy replaced it or the network failed, leaves a sentence in the map's place: the list of links
 * that goes with the map says the same. The failure is not kept: the next map that mounts, after a
 * move to another page and back, tries the chunk again.
 */
export const loadGraphChart = (
  load: () => Promise<{ default: GraphChartComponent }> = () => import("./GraphChart"),
): GraphChartLoader => {
  let failed = false;
  const attempt = () =>
    lazy<GraphChartComponent>(() =>
      load().catch((): { default: GraphChartComponent } => {
        failed = true;
        return { default: Unavailable };
      }),
    );
  let current = attempt();
  return () => {
    if (failed) {
      failed = false;
      current = attempt();
    }
    return current;
  };
};

const graphChart = loadGraphChart();

const never = () => () => {};

/** False on the server and while the browser hydrates the page the server wrote, then true. */
const useIsClient = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/**
 * A map of a site's pages: a dot for each page and a line for each link between two, from
 * `buildDocsGraph`. Pointing at a page, or reaching it with the keyboard, lights its links;
 * clicking it or pressing Enter opens it. The chart is drawn in the browser, from code loaded only
 * here; the page's HTML holds a sentence in its place, so a reader with no script reads the list of
 * links that goes with the map (`DocsGraphIndex`).
 */
export const DocsGraphView = ({
  graph,
  chart = graphChart,
}: {
  graph: DocsGraph;
  /** What gives the component that draws the map, once per mount; a test gives its own. */
  chart?: GraphChartLoader;
}) => {
  const t = useEngineT();
  const [Chart] = useState(chart);
  const isClient = useIsClient();
  const waiting = <Message text={t("graph.loading")} />;
  return (
    <VStack xstyle={styles.frame} data-docs-graph="">
      {isClient ? (
        <Suspense fallback={waiting}>
          <Chart graph={graph} />
        </Suspense>
      ) : (
        waiting
      )}
    </VStack>
  );
};
