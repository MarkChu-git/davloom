import { Lightbox } from "@astryxdesign/core/Lightbox";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { LINKED_IMAGE } from "./prepare";

const styles = stylex.create({
  button: {
    display: "block",
    maxWidth: "100%",
    margin: 0,
    marginBlock: spacingVars["--spacing-4"],
    padding: 0,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colorVars["--color-border"],
    borderRadius: radiusVars["--radius-element"],
    backgroundColor: "transparent",
    cursor: "zoom-in",
    overflow: "hidden",
  },
  image: { display: "block", maxWidth: "100%", height: "auto" },
});

/**
 * An image of a page that opens full size when clicked, as Fumadocs' ImageZoom. One inside a link,
 * such as a badge, stays an image: a click on it follows the link.
 */
export const ZoomImage = ({ src, alt }: { src: string; alt: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  if (src.endsWith(LINKED_IMAGE)) {
    return (
      <img src={src.slice(0, -LINKED_IMAGE.length)} alt={alt} loading="lazy" decoding="async" />
    );
  }
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} {...stylex.props(styles.button)}>
        <img src={src} alt={alt} loading="lazy" decoding="async" {...stylex.props(styles.image)} />
      </button>
      <Lightbox isOpen={isOpen} onOpenChange={setIsOpen} media={{ src, alt }} hasZoom />
    </>
  );
};
