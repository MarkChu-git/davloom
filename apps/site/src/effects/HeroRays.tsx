import * as stylex from "@stylexjs/stylex";
import LightRays from "./LightRays";
import { usePageScheme } from "./scheme";

const styles = stylex.create({
  box: { position: "absolute", inset: 0, pointerEvents: "none" },
});

/**
 * The hero's light: React Bits' LightRays, white on the dark page, and on the light page, where
 * white light could not show, its ink mode in silver, brighter because ink on white shows less.
 */
export const HeroRays = () => {
  const light = usePageScheme() === "light";
  return (
    <div data-hero-light="" {...stylex.props(styles.box)}>
      <LightRays
        raysColor={light ? "#6b7385" : "#f2f4ff"}
        lightMode={light}
        intensity={light ? 2 : 1}
      />
    </div>
  );
};
