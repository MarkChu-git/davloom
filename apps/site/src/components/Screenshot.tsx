import { colorVars, radiusVars, shadowVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useAppearanceMode } from "./appearance";

const styles = stylex.create({
  frame: {
    display: "block",
    width: "100%",
    height: "auto",
    borderRadius: radiusVars["--radius-container"],
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    boxShadow: shadowVars["--shadow-high"],
    backgroundColor: colorVars["--color-background-card"],
  },
});

/**
 * A screenshot of the Dashboard in the color mode the page is in. With no mode chosen the picture
 * follows the browser's scheme, as the page does, so the prerendered HTML needs no script for it.
 */
export const Screenshot = ({
  light,
  dark,
  alt,
  width,
  height,
  first = false,
}: {
  light: string;
  dark: string;
  alt: string;
  width: number;
  height: number;
  /** Whether it is the largest thing in the first screen: it is then fetched before all else. */
  first?: boolean;
}) => {
  // A picture below the first screen waits until the visitor scrolls near it, and the one in it
  // asks for its bytes first, so the pictures do not share the connection with the largest paint.
  const loading = first
    ? ({ fetchPriority: "high" } as const)
    : ({ loading: "lazy", decoding: "async" } as const);
  const mode = useAppearanceMode();
  if (mode !== "system") {
    return (
      <img
        {...stylex.props(styles.frame)}
        src={mode === "dark" ? dark : light}
        alt={alt}
        width={width}
        height={height}
        {...loading}
      />
    );
  }
  return (
    <picture>
      <source media="(prefers-color-scheme: dark)" srcSet={dark} />
      <img
        {...stylex.props(styles.frame)}
        src={light}
        alt={alt}
        width={width}
        height={height}
        {...loading}
      />
    </picture>
  );
};
