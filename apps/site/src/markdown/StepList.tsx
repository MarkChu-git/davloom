import { VStack } from "@astryxdesign/core/Layout";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";

const styles = stylex.create({
  list: {
    listStyle: "none",
    margin: 0,
    marginBlock: spacingVars["--spacing-4"],
    padding: 0,
    counterReset: "step",
  },
  // A step: its number hangs in the margin on the left, and a rule runs down to the next one.
  step: {
    position: "relative",
    counterIncrement: "step",
    paddingInlineStart: spacingVars["--spacing-10"],
    paddingBlockEnd: spacingVars["--spacing-4"],
    "::before": {
      content: "counter(step)",
      position: "absolute",
      insetInlineStart: 0,
      insetBlockStart: 0,
      width: "1.75rem",
      height: "1.75rem",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radiusVars["--radius-full"],
      backgroundColor: colorVars["--color-background-muted"],
      color: colorVars["--color-text-primary"],
      fontSize: "0.8125rem",
      fontWeight: 600,
    },
    "::after": {
      content: '""',
      position: "absolute",
      insetInlineStart: "calc(0.875rem - 0.5px)",
      insetBlockStart: "2.25rem",
      insetBlockEnd: spacingVars["--spacing-2"],
      width: "1px",
      backgroundColor: colorVars["--color-border"],
    },
  },
  last: { "::after": { display: "none" } },
});

/** Numbered steps joined by a line, as Fumadocs' Steps. Each holds the heading and text of a step. */
export const StepList = ({ steps }: { steps: readonly ReactNode[] }) => (
  <ol {...stylex.props(styles.list)}>
    {steps.map((step, index) => (
      // The steps are fixed by the page's text, so their place is their identity.
      <li key={index} {...stylex.props(styles.step, index === steps.length - 1 && styles.last)}>
        <VStack>{step}</VStack>
      </li>
    ))}
  </ol>
);
