import { VStack } from "@astryxdesign/core/Layout";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import type { ComponentProps } from "react";

const styles = stylex.create({
  container: {
    width: "100%",
    maxWidth: "74rem",
    marginInline: "auto",
    paddingInline: spacingVars["--spacing-4"],
    boxSizing: "border-box",
  },
});

/** A column as wide as the site's pages are, centered, that every section of a page sits in. */
export const Container = (props: ComponentProps<typeof VStack>) => (
  <VStack {...props} xstyle={styles.container} />
);
