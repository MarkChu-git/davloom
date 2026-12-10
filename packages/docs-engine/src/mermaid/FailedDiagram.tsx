import {
  borderVars,
  colorVars,
  radiusVars,
  spacingVars,
  typeScaleVars,
  typographyVars,
} from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useEngineT } from "../i18n/context";
import { Frame, type DiagramProps } from "./figure";

// Only a diagram drawn in the reader's browser can fail, so this is in that chunk.

const styles = stylex.create({
  error: {
    margin: 0,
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
  errorDetail: {
    margin: 0,
    marginTop: spacingVars["--spacing-2"],
    overflowX: "auto",
    fontFamily: typographyVars["--font-family-code"],
    fontSize: typeScaleVars["--text-code-size"],
    whiteSpace: "pre-wrap",
  },
});

/**
 * A diagram that could not be drawn: what went wrong, said in words, with Mermaid's own message
 * when it has one, and the text below to correct it in.
 */
export const FailedDiagram = ({
  reason,
  detail,
  ...props
}: DiagramProps & { reason: "failed" | "unavailable"; detail?: string }) => {
  const t = useEngineT();
  return (
    <Frame {...props}>
      {() => (
        <div role="alert" {...stylex.props(styles.error)}>
          <p {...stylex.props(styles.errorMessage)}>{t(`mermaid.${reason}`)}</p>
          {detail === undefined ? null : <pre {...stylex.props(styles.errorDetail)}>{detail}</pre>}
        </div>
      )}
    </Frame>
  );
};
