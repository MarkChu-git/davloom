import * as stylex from "@stylexjs/stylex";
import { Suspense } from "react";
import { useMathEngine } from "./math";

const styles = stylex.create({
  block: { display: "block", overflowX: "auto", marginBlock: "1rem", textAlign: "center" },
});

type Display = "inline" | "block";

const Formula = ({ value, display }: { value: string; display: Display }) => {
  const temml = useMathEngine();
  const html = temml.renderToString(value, {
    displayMode: display === "block",
    throwOnError: false,
  });
  return (
    <span
      {...(display === "block" ? stylex.props(styles.block) : {})}
      // Temml writes MathML from the formula and escapes what it does not know; it takes no HTML in.
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

/**
 * A formula written between dollar signs, as MathML: the browser draws it, so a page carries no
 * fonts or scripts for it and it is in the prerendered HTML. A formula Temml cannot read shows its
 * text and the reason, in red, instead of failing the page. Until the engine is loaded, which a
 * route does before it renders the page, the formula shows as it was written.
 */
export const MathView = ({ value, display }: { value: string; display: Display }) => (
  <Suspense fallback={<code>{display === "block" ? `$$${value}$$` : `$${value}$`}</code>}>
    <Formula value={value} display={display} />
  </Suspense>
);
