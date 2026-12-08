import * as stylex from "@stylexjs/stylex";
import { mathEngine } from "./math";

const styles = stylex.create({
  // KaTeX centers a block and spaces it from the text around it; this only lets a wide one scroll.
  block: { display: "block", overflowX: "auto", overflowY: "hidden" },
});

type Display = "inline" | "block";

/**
 * A formula written between dollar signs or in a `math` fence, set by KaTeX as Fumadocs does: it is
 * in the prerendered HTML, with MathML beside it for screen readers. A formula KaTeX cannot read
 * shows its text and the reason, in red, instead of failing the page.
 *
 * A route loads the engine before it draws a page that has a formula, on the server and on a visit
 * that starts in the browser. A page that arrives prerendered is hydrated without the engine, which
 * is a quarter of a megabyte a reader would wait for: the formulas the server wrote stay as they
 * are, and the engine comes only if the reader goes on to another page that has one.
 */
export const MathView = ({ value, display }: { value: string; display: Display }) => {
  const engine = mathEngine();
  const html =
    engine?.renderToString(value, { displayMode: display === "block", throwOnError: false }) ?? "";
  return (
    <span
      {...(display === "block" ? stylex.props(styles.block) : {})}
      // The hydrated page keeps what the server wrote here, so the two may differ on purpose.
      suppressHydrationWarning
      // KaTeX writes HTML and MathML from the formula and escapes what it does not know; it takes
      // no HTML in, and `trust` stays off.
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
