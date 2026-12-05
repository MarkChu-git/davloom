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
}: {
  light: string;
  dark: string;
  alt: string;
  width: number;
  height: number;
}) => {
  const mode = useAppearanceMode();
  if (mode !== "system") {
    return (
      <img
        {...stylex.props(styles.frame)}
        src={mode === "dark" ? dark : light}
        alt={alt}
        width={width}
        height={height}
      />
    );
  }
  return (
    <picture>
      <source media="(prefers-color-scheme: dark)" srcSet={dark} />
      <img {...stylex.props(styles.frame)} src={light} alt={alt} width={width} height={height} />
    </picture>
  );
};
