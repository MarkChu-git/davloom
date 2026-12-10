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
import { useId, type ReactNode } from "react";
import { useEngineT } from "../i18n/context";
import { naturalWidth } from "./source";

/** A diagram is never scaled down below this many pixels wide (or its natural width, if less). */
export const MIN_WIDTH = 600;

const styles = stylex.create({
  figure: { margin: 0, marginBlock: spacingVars["--spacing-4"] },
  // A diagram wider than the page scrolls sideways instead of breaking the layout, as a DOT one.
  scroll: {
    overflowX: "auto",
    outlineOffset: focusVars["--focus-outline-offset"],
    ":focus-visible": {
      outlineWidth: focusVars["--focus-outline-width"],
      outlineStyle: focusVars["--focus-outline-style"],
      outlineColor: focusVars["--focus-outline-color"],
    },
  },
  // Mermaid's SVG is as wide as this box up to its own width, set in its `style`, and centered.
  canvas: { textAlign: "center", lineHeight: 0 },
  status: {
    margin: 0,
    padding: spacingVars["--spacing-4"],
    borderWidth: borderVars["--border-width"],
    borderStyle: "dashed",
    borderColor: colorVars["--color-border-emphasized"],
    borderRadius: radiusVars["--radius-container"],
    color: colorVars["--color-text-secondary"],
    fontFamily: typographyVars["--font-family-body"],
    fontSize: typeScaleVars["--text-body-size"],
  },
  details: {
    marginTop: spacingVars["--spacing-2"],
    color: colorVars["--color-text-secondary"],
    fontFamily: typographyVars["--font-family-body"],
    fontSize: typeScaleVars["--text-supporting-size"],
  },
  summary: {
    cursor: "pointer",
    width: "fit-content",
    borderRadius: radiusVars["--radius-element"],
    ":focus-visible": {
      outlineWidth: focusVars["--focus-outline-width"],
      outlineStyle: focusVars["--focus-outline-style"],
      outlineColor: focusVars["--focus-outline-color"],
    },
  },
  source: {
    margin: 0,
    marginTop: spacingVars["--spacing-2"],
    padding: spacingVars["--spacing-3"],
    overflowX: "auto",
    borderRadius: radiusVars["--radius-element"],
    backgroundColor: colorVars["--color-background-muted"],
    color: colorVars["--color-text-primary"],
    fontFamily: typographyVars["--font-family-code"],
    fontSize: typeScaleVars["--text-code-size"],
    whiteSpace: "pre",
  },
});

/** The text of a diagram, folded under the picture: what a reader without the picture reads. */
const Source = ({ id, source }: { id: string; source: string }) => {
  const t = useEngineT();
  return (
    <details {...stylex.props(styles.details)}>
      <summary {...stylex.props(styles.summary)}>{t("mermaid.source")}</summary>
      <pre id={id} {...stylex.props(styles.source)}>
        {source}
      </pre>
    </details>
  );
};

/** The frame every state of a diagram shares, so the page's HTML and the browser agree on it. */
export const Frame = ({
  diagram,
  name,
  children,
  source,
}: {
  diagram: string;
  name: string;
  source: string;
  children: (sourceId: string) => ReactNode;
}) => {
  const id = `${diagram}${useId().replace(/[^A-Za-z0-9_-]/g, "_")}`;
  return (
    <figure data-diagram={diagram} aria-label={name} {...stylex.props(styles.figure)}>
      {children(`${id}-source`)}
      <Source id={`${id}-source`} source={source} />
    </figure>
  );
};

/** The props of each state of a diagram. */
export interface DiagramProps {
  /** The diagram's key, `diagramKey(source)`. */
  readonly diagram: string;
  readonly source: string;
  /** What a screen reader calls the picture. */
  readonly name: string;
}

/**
 * A drawn diagram: the SVG, a picture with a name and the text as its description, in a box that
 * scrolls sideways on a narrow window and takes the keyboard's focus for that.
 */
export const DrawnDiagram = ({ svg, ...props }: DiagramProps & { svg: string }) => {
  const natural = naturalWidth(svg);
  return (
    <Frame {...props}>
      {(sourceId) => (
        <div
          role="img"
          aria-label={props.name}
          aria-describedby={sourceId}
          tabIndex={0}
          {...stylex.props(styles.scroll)}
        >
          <div
            data-diagram-svg=""
            {...stylex.props(styles.canvas)}
            style={natural === 0 ? undefined : { minWidth: Math.min(natural, MIN_WIDTH) }}
            // The build or the browser drew this with Mermaid's strict security and sanitizeSvg
            // kept only the elements and attributes that draw.
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      )}
    </Frame>
  );
};

/** A diagram the reader's browser is drawing, or will draw once its script runs. */
export const PendingDiagram = (props: DiagramProps) => {
  const t = useEngineT();
  return (
    <Frame {...props}>
      {() => (
        <p role="status" {...stylex.props(styles.status)}>
          {t("mermaid.loading")}
        </p>
      )}
    </Frame>
  );
};
