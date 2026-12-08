import {
  borderVars,
  colorVars,
  focusVars,
  radiusVars,
  spacingVars,
  typeScaleVars,
  typographyVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useId, useMemo, type ReactNode } from "react";
import { useEngineT } from "../i18n/context";
import { DotError, parseDot, type Tone } from "./dot";
import {
  CAP,
  EDGE_LINE,
  NODE_LINE,
  layoutGraph,
  pathData,
  type LaidCluster,
  type LaidEdge,
  type LaidNode,
} from "./layout";

/** A diagram is never scaled down below this many pixels wide (or its natural width, if less). */
export const MIN_WIDTH = 600;

const TONES: Tone[] = ["accent", "success", "warning", "danger", "muted"];

const styles = stylex.create({
  figure: {
    margin: 0,
    marginBlock: spacingVars["--spacing-4"],
    // A diagram wider than the page scrolls sideways instead of breaking the layout.
    overflowX: "auto",
    outlineOffset: focusVars["--focus-outline-offset"],
    ":focus-visible": {
      outlineWidth: focusVars["--focus-outline-width"],
      outlineStyle: focusVars["--focus-outline-style"],
      outlineColor: focusVars["--focus-outline-color"],
    },
  },
  // Its natural and its least width differ from one diagram to the next: they go in `style`.
  svg: { display: "block", width: "100%", height: "auto", marginInline: "auto" },
  cluster: {
    fill: colorVars["--color-background-muted"],
    stroke: colorVars["--color-border-emphasized"],
    strokeWidth: borderVars["--border-width"],
    rx: radiusVars["--radius-container"],
  },
  clusterLabel: {
    fill: colorVars["--color-text-secondary"],
    fontFamily: typographyVars["--font-family-body"],
    fontSize: typeScaleVars["--text-supporting-size"],
    fontWeight: typeScaleVars["--text-label-weight"],
  },
  shape: {
    fill: colorVars["--color-background-card"],
    stroke: colorVars["--color-text-secondary"],
    strokeWidth: borderVars["--border-width"],
    strokeLinejoin: "round",
  },
  // `rx` of the CSS reaches every shape that has one, so only the rectangle is given it.
  rounded: { rx: radiusVars["--radius-element"] },
  toned: { strokeWidth: `calc(${borderVars["--border-width"]} * 2)` },
  filled: { fill: colorVars["--color-background-muted"] },
  plain: { fill: "transparent", stroke: "none" },
  dashed: { strokeDasharray: "5 4" },
  text: {
    fill: colorVars["--color-text-primary"],
    fontFamily: typographyVars["--font-family-body"],
    fontSize: typeScaleVars["--text-label-size"],
    fontWeight: typeScaleVars["--text-label-weight"],
  },
  link: {
    cursor: "pointer",
    ":focus-visible": {
      outlineWidth: focusVars["--focus-outline-width"],
      outlineStyle: focusVars["--focus-outline-style"],
      outlineColor: focusVars["--focus-outline-color"],
    },
  },
  edge: {
    fill: "none",
    stroke: colorVars["--color-text-secondary"],
    strokeWidth: borderVars["--border-width"],
    strokeLinejoin: "round",
  },
  arrow: { fill: colorVars["--color-text-secondary"] },
  edgeLabel: {
    fill: colorVars["--color-text-secondary"],
    fontFamily: typographyVars["--font-family-body"],
    fontSize: typeScaleVars["--text-supporting-size"],
    fontWeight: typeScaleVars["--text-supporting-weight"],
  },
  error: {
    margin: 0,
    marginBlock: spacingVars["--spacing-4"],
    padding: spacingVars["--spacing-4"],
    borderWidth: borderVars["--border-width"],
    borderStyle: "solid",
    borderColor: colorVars["--color-border-error"],
    borderRadius: radiusVars["--radius-container"],
    backgroundColor: colorVars["--color-error-muted"],
    color: colorVars["--color-text-primary"],
    fontFamily: typographyVars["--font-family-body"],
    fontSize: typeScaleVars["--text-body-size"],
  },
  errorMessage: { margin: 0, fontWeight: typeScaleVars["--text-label-weight"] },
  errorSource: {
    margin: 0,
    marginTop: spacingVars["--spacing-3"],
    overflowX: "auto",
    fontFamily: typographyVars["--font-family-code"],
    fontSize: typeScaleVars["--text-code-size"],
    whiteSpace: "pre",
  },
});

/** Each tone names a color of the theme, so the diagram follows light and dark with no script. */
const toneStroke = stylex.create({
  accent: { stroke: colorVars["--color-accent"] },
  success: { stroke: colorVars["--color-border-success"] },
  warning: { stroke: colorVars["--color-border-warning"] },
  danger: { stroke: colorVars["--color-border-error"] },
  muted: { stroke: colorVars["--color-icon-disabled"] },
});

const toneFill = stylex.create({
  accent: { fill: colorVars["--color-accent-muted"] },
  success: { fill: colorVars["--color-success-muted"] },
  warning: { fill: colorVars["--color-warning-muted"] },
  danger: { fill: colorVars["--color-error-muted"] },
  muted: { fill: colorVars["--color-background-muted"] },
});

const toneArrow = stylex.create({
  accent: { fill: colorVars["--color-accent"] },
  success: { fill: colorVars["--color-border-success"] },
  warning: { fill: colorVars["--color-border-warning"] },
  danger: { fill: colorVars["--color-border-error"] },
  muted: { fill: colorVars["--color-icon-disabled"] },
});

const isExternal = (url: string): boolean => /^(https?:|mailto:|\/\/)/i.test(url);

const NodeShape = ({ node }: { node: LaidNode }) => {
  const { x, y, width, height } = node;
  const left = x - width / 2;
  const top = y - height / 2;
  const look = [
    styles.shape,
    node.filled && styles.filled,
    node.tone !== undefined && styles.toned,
    node.tone !== undefined && toneStroke[node.tone],
    node.filled && node.tone !== undefined && toneFill[node.tone],
    node.dashed && styles.dashed,
  ];
  if (node.shape === "ellipse") {
    return <ellipse cx={x} cy={y} rx={width / 2} ry={height / 2} {...stylex.props(look)} />;
  }
  if (node.shape === "diamond") {
    const points = `${x},${top} ${left + width},${y} ${x},${top + height} ${left},${y}`;
    return <polygon points={points} {...stylex.props(look)} />;
  }
  if (node.shape === "cylinder") {
    const rx = width / 2;
    const bottom = top + height - CAP;
    const body =
      `M${left} ${top + CAP}A${rx} ${CAP} 0 0 1 ${left + width} ${top + CAP}` +
      `V${bottom}A${rx} ${CAP} 0 0 1 ${left} ${bottom}Z` +
      `M${left} ${top + CAP}A${rx} ${CAP} 0 0 0 ${left + width} ${top + CAP}`;
    return <path d={body} {...stylex.props(look)} />;
  }
  // Plain text has no outline unless it is filled; its rectangle stays as the target of a link.
  const props = stylex.props(
    look,
    styles.rounded,
    node.shape === "plaintext" && !node.filled && styles.plain,
  );
  return <rect x={left} y={top} width={width} height={height} rx={8} {...props} />;
};

const NodeText = ({ node }: { node: LaidNode }) => {
  const first = node.y + node.textDy - ((node.lines.length - 1) * NODE_LINE) / 2;
  return (
    <text textAnchor="middle" dominantBaseline="central" {...stylex.props(styles.text)}>
      {node.lines.map((line, index) => (
        // The lines of a label never reorder.
        // oxlint-disable-next-line react/no-array-index-key
        <tspan key={index} x={node.x} y={first + index * NODE_LINE}>
          {line}
        </tspan>
      ))}
    </text>
  );
};

const NodeView = ({ node }: { node: LaidNode }) => {
  const content = (
    <>
      <NodeShape node={node} />
      <NodeText node={node} />
    </>
  );
  if (node.url === undefined) return <g>{content}</g>;
  const external = isExternal(node.url);
  return (
    <a
      href={node.url}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      {...stylex.props(styles.link)}
    >
      {content}
    </a>
  );
};

const ClusterView = ({ cluster }: { cluster: LaidCluster }) => {
  const left = cluster.x - cluster.width / 2;
  const top = cluster.y - cluster.height / 2;
  return (
    <g>
      <rect
        x={left}
        y={top}
        width={cluster.width}
        height={cluster.height}
        rx={12}
        {...stylex.props(styles.cluster)}
      />
      {cluster.label === undefined ? null : (
        <text
          x={cluster.label.x}
          y={cluster.label.y}
          textAnchor={cluster.label.anchor}
          dominantBaseline="central"
          {...stylex.props(styles.clusterLabel)}
        >
          {cluster.label.text}
        </text>
      )}
    </g>
  );
};

const EdgeLabel = ({ label }: { label: NonNullable<LaidEdge["label"]> }) => (
  <text textAnchor="middle" dominantBaseline="central" {...stylex.props(styles.edgeLabel)}>
    {label.lines.map((line, index) => (
      // oxlint-disable-next-line react/no-array-index-key
      <tspan
        key={index}
        x={label.x}
        y={label.y + (index - label.lines.length / 2 + 0.5) * EDGE_LINE}
      >
        {line}
      </tspan>
    ))}
  </text>
);

const EdgeView = ({ edge, marker }: { edge: LaidEdge; marker: string }) => (
  <g>
    <path
      d={pathData(edge.points)}
      markerEnd={edge.arrow ? `url(#${marker}-${edge.tone ?? "plain"})` : undefined}
      {...stylex.props(
        styles.edge,
        edge.tone !== undefined && toneStroke[edge.tone],
        edge.dashed && styles.dashed,
      )}
    />
    {edge.label === undefined ? null : <EdgeLabel label={edge.label} />}
  </g>
);

/** One arrowhead for lines of no tone and one for each tone, so each takes its line's color. */
const Markers = ({ id }: { id: string }): ReactNode =>
  [undefined, ...TONES].map((tone) => (
    <marker
      key={tone ?? "plain"}
      id={`${id}-${tone ?? "plain"}`}
      viewBox="0 0 10 10"
      refX={10}
      refY={5}
      markerWidth={9}
      markerHeight={9}
      markerUnits="userSpaceOnUse"
      orient="auto"
    >
      <path
        d="M0 0L10 5L0 10Z"
        {...stylex.props(styles.arrow, tone !== undefined && toneArrow[tone])}
      />
    </marker>
  ));

const DiagramError = ({ error, source }: { error: DotError; source: string }) => {
  const t = useEngineT();
  return (
    <figure role="alert" {...stylex.props(styles.error)}>
      <p {...stylex.props(styles.errorMessage)}>
        {t("diagram.failed")} {error.describe()}
      </p>
      <pre {...stylex.props(styles.errorSource)}>{source}</pre>
    </figure>
  );
};

/**
 * A diagram written in the DOT subset of `parseDot`, drawn as an inline SVG while the page renders:
 * it is in the prerendered HTML and needs no script. A source with a mistake is shown with the
 * mistake in place of the diagram.
 *
 * The accessible name is the graph's own `label`, then `label`, then "Diagram". A diagram that
 * links to pages is a group rather than an image, because an image hides its links from
 * assistive technology.
 */
export const Graph = ({ source, label }: { source: string; label?: string }) => {
  const t = useEngineT();
  const id = `dg${useId().replace(/[^A-Za-z0-9_-]/g, "_")}`;
  const drawn = useMemo(() => {
    try {
      const graph = parseDot(source);
      return { ok: true as const, graph, layout: layoutGraph(graph) };
    } catch (error) {
      if (error instanceof DotError) return { ok: false as const, error };
      throw error;
    }
  }, [source]);
  if (!drawn.ok) return <DiagramError error={drawn.error} source={source} />;

  const { graph, layout } = drawn;
  const name = graph.label ?? label ?? t("diagram.name");
  const linked = layout.nodes.some((node) => node.url !== undefined);
  const natural = Math.round(layout.width);
  return (
    <figure tabIndex={0} aria-label={name} {...stylex.props(styles.figure)}>
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        role={linked ? "group" : "img"}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
        {...stylex.props(styles.svg)}
        style={{ maxWidth: natural, minWidth: Math.min(natural, MIN_WIDTH) }}
      >
        <title id={`${id}-title`}>{name}</title>
        <desc id={`${id}-desc`}>{layout.description}</desc>
        <defs>
          <Markers id={id} />
        </defs>
        {layout.clusters.map((cluster) => (
          <ClusterView key={cluster.id} cluster={cluster} />
        ))}
        {layout.edges.map((edge, index) => (
          // oxlint-disable-next-line react/no-array-index-key
          <EdgeView key={index} edge={edge} marker={id} />
        ))}
        {layout.nodes.map((node) => (
          <NodeView key={node.id} node={node} />
        ))}
      </svg>
    </figure>
  );
};
