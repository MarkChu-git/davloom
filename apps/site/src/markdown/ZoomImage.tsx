import { Lightbox } from "@astryxdesign/core/Lightbox";
import { colorVars, radiusVars, spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";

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

/** An image of a page that opens full size when clicked, as Fumadocs' ImageZoom. */
export const ZoomImage = ({ src, alt }: { src: string; alt: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={alt}
        onClick={() => setIsOpen(true)}
        {...stylex.props(styles.button)}
      >
        <img src={src} alt="" loading="lazy" decoding="async" {...stylex.props(styles.image)} />
      </button>
      <Lightbox isOpen={isOpen} onOpenChange={setIsOpen} media={{ src, alt }} hasZoom />
    </>
  );
};
