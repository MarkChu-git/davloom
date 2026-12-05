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
  lightSmall,
  darkSmall,
  sizes,
  alt,
  width,
  height,
  first = false,
}: {
  /** The picture at twice its largest size, for a screen that needs the detail. */
  light: string;
  dark: string;
  /** The same picture at half the size: the phone that shows it 380 pixels wide gets this one. */
  lightSmall: string;
  darkSmall: string;
  /** How wide the picture is on the page, for the browser to pick between the two sizes. */
  sizes: string;
  alt: string;
  width: number;
  height: number;
  /** Whether it is the largest thing in the first screen: it is then fetched before all else. */
  first?: boolean;
}) => {
  // A picture below the first screen waits until the visitor scrolls near it. The one in the first
  // screen asks for its bytes first, so the pictures do not share the connection with the largest
  // paint, and is decoded before the first frame, so that frame holds the largest paint too.
  const loading = first
    ? ({ fetchPriority: "high", decoding: "sync" } as const)
    : ({ loading: "lazy", decoding: "async" } as const);
  const mode = useAppearanceMode();
  const image = (large: string, small: string) => ({
    src: small,
    srcSet: `${small} 1280w, ${large} 2560w`,
    sizes,
  });
  if (mode !== "system") {
    return (
      <img
        {...stylex.props(styles.frame)}
        {...(mode === "dark" ? image(dark, darkSmall) : image(light, lightSmall))}
        alt={alt}
        width={width}
        height={height}
        {...loading}
      />
    );
  }
  return (
    <picture>
      <source
        media="(prefers-color-scheme: dark)"
        srcSet={`${darkSmall} 1280w, ${dark} 2560w`}
        sizes={sizes}
      />
      <img
        {...stylex.props(styles.frame)}
        {...image(light, lightSmall)}
        alt={alt}
        width={width}
        height={height}
        {...loading}
      />
    </picture>
  );
};
