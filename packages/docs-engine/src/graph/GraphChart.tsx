import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { colorVars, textSizeVars, typographyVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { defineChart, dot, link, text, type ChartPoint } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { Chart } from "@tanstack/react-charts";
import { useMemo, useState, useSyncExternalStore } from "react";
import { useDocsNavigate } from "../chrome/host";
import { useEngineT } from "../i18n/context";
import { neighboursOf, type DocsGraph } from "./graph";
import { layoutGraph, type GraphLayout, type PlacedEdge, type PlacedNode } from "./layout";
import { NARROW_ASPECT, NARROW_HEIGHT, NARROW_QUERY, WIDE_ASPECT, WIDE_HEIGHT } from "./size";

// The map of the documentation, drawn by TanStack Charts: a line for each link and a dot with a
// label for each page, as Fumadocs' Graph View draws them (`components/graph-view.tsx`: a circle and
// its text below it, the links and the circles of the page under the pointer and of its neighbours
// in the primary color, a click that opens the page). The chart's own focus model lets a keyboard
// walk the pages with the arrow keys and open one with Enter, which Fumadocs' canvas has no way to.
// This module is loaded only where a map is shown (`DocsGraphView`).

// The paints are the theme's CSS variables, so the map follows light and dark mode without being
// drawn again.
const ACTIVE = colorVars["--color-accent"];
const PAGE = colorVars["--color-icon-secondary"];
const LABEL = colorVars["--color-text-primary"];
const LINE = colorVars["--color-border-emphasized"];

const styles = stylex.create({
  chart: {
    color: LABEL,
    fontFamily: typographyVars["--font-family-body"],
    fontSize: textSizeVars["--font-size-xs"],
    "--ts-chart-focus-fill": colorVars["--color-background-card"],
  },
  // Two lines' room, so a longer sentence does not move what is below the map.
  status: { minBlockSize: "2.75rem" },
});

/** The radius of a page's dot: a page more links touch is a little larger. */
export const radiusOf = (node: PlacedNode): number => 5 + Math.min(node.degree, 8) * 0.6;

/**
 * The definition of the map: the links under the dots, a label under each dot, and the links and
 * dots of the page `active` and of the pages it links with in the accent color.
 */
export const graphDefinition = (
  { nodes, edges, xDomain, yDomain }: GraphLayout,
  active: string | null,
  fontSize: number,
) => {
  const touches = (edge: PlacedEdge) => edge.source === active || edge.target === active;
  const lit = new Set<string>(
    active === null
      ? []
      : [active, ...edges.filter(touches).flatMap((edge) => [edge.source, edge.target])],
  );
  return defineChart({
    marks: [
      decorative(
        link(edges, {
          id: "links",
          x1: "x1",
          y1: "y1",
          x2: "x2",
          y2: "y2",
          key: (edge) => `${edge.source}->${edge.target}`,
          stroke: (edge) => (touches(edge) ? ACTIVE : LINE),
          strokeWidth: (edge) => (touches(edge) ? 2 : 1.25),
        }),
      ),
      dot(nodes, {
        id: "pages",
        x: "x",
        y: "y",
        key: "id",
        r: radiusOf,
        fill: PAGE,
        states: [{ when: ({ datum }) => lit.has(datum.id), style: { fill: ACTIVE } }],
      }),
      decorative(
        text(nodes, {
          id: "labels",
          x: "x",
          y: "y",
          key: "id",
          text: "label",
          fill: LABEL,
          fontSize,
          fontWeight: 500,
          dy: (node) => radiusOf(node) + fontSize,
        }),
      ),
    ],
    scales: {
      x: { scale: scaleLinear().domain([xDomain[0], xDomain[1]]) },
      y: { scale: scaleLinear().domain([yDomain[0], yDomain[1]]) },
    },
    guides: false,
    margin: 16,
  });
};

const subscribeTo = (query: string) => (changed: () => void) => {
  const list = window.matchMedia(query);
  list.addEventListener("change", changed);
  return () => list.removeEventListener("change", changed);
};
const subscribeNarrow = subscribeTo(NARROW_QUERY);

/** Whether the window is a phone's width, where the map stands upright. */
const useIsNarrow = (): boolean =>
  useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );

/** The map of a site's pages and the links between them; see `DocsGraphView`. */
const GraphChart = ({ graph }: { graph: DocsGraph }) => {
  const t = useEngineT();
  const navigate = useDocsNavigate();
  const isNarrow = useIsNarrow();
  const layout = useMemo(
    () => layoutGraph(graph, isNarrow ? NARROW_ASPECT : WIDE_ASPECT),
    [graph, isNarrow],
  );
  const [active, setActive] = useState<PlacedNode | null>(null);
  const definition = useMemo(
    () => graphDefinition(layout, active?.id ?? null, isNarrow ? 11 : 12),
    [layout, active, isNarrow],
  );
  const pageOf = (point: ChartPoint | null): PlacedNode | null =>
    point === null ? null : (layout.nodes.find((node) => node === point.datum) ?? null);
  const neighbours = active === null ? undefined : neighboursOf(graph, active.id);
  return (
    <VStack gap={2}>
      <Chart
        {...stylex.props(styles.chart)}
        definition={definition}
        height={isNarrow ? NARROW_HEIGHT : WIDE_HEIGHT}
        ariaLabel={t("graph.chart")}
        ariaDescription={t("graph.chartHelp")}
        onFocusChange={(point) => setActive(pageOf(point))}
        onSelect={(point) => {
          const page = pageOf(point);
          if (page !== null) void navigate(page.href);
        }}
      />
      <Text
        type="supporting"
        color="secondary"
        role="status"
        aria-live="polite"
        xstyle={styles.status}
      >
        {active === null || neighbours === undefined
          ? t("graph.hint")
          : t("graph.focused", {
              label: active.label,
              outgoing: neighbours.outgoing.length,
              incoming: neighbours.incoming.length,
            })}
      </Text>
    </VStack>
  );
};

export default GraphChart;
